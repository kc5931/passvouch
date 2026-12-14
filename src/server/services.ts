import { getDb } from "../db";
import type { Db } from "../db";
import { createDohKeyResolver } from "../lib/zkemail/dkim";
import { DEMO_DKIM_DOMAIN, DEMO_DKIM_SELECTOR } from "../lib/zkemail/parsers";
import type { DkimKeyResolver } from "../lib/zkemail/types";
import { getChainRuntime } from "./chain";
import type { ChainRuntime } from "./chain";
import type { SimClock } from "./chain/simulator/adapter";
import { getDealPublisher } from "./deals/notify";
import type { DealPublisher } from "./deals/notify";
import { getDemoSigner } from "./email/demo-generator";
import { createGmailClient } from "./email/gmail";
import type { GmailClient } from "./email/gmail";
import { getConfig } from "./env";
import type { AppConfig, PassVouchEnv } from "./env";

/** The subset of Workers KV the server uses. */
export interface KvLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

/** Everything a procedure, the keeper, or the indexer needs, built once per request or alarm. */
export interface Services {
  env: PassVouchEnv;
  db: Db;
  config: AppConfig;
  runtime: ChainRuntime;
  kv: KvLike | null;
  resolver: DkimKeyResolver;
  gmail: GmailClient;
  publisher: DealPublisher;
}

export interface ServiceOverrides {
  clock?: SimClock;
  resolver?: DkimKeyResolver;
  publisher?: DealPublisher;
  gmail?: GmailClient;
  kv?: KvLike | null;
}

export function createServices(env: PassVouchEnv, overrides: ServiceOverrides = {}): Services {
  const config = getConfig(env);
  const kv =
    overrides.kv === undefined ? ((env.CACHE as KvLike | undefined) ?? null) : overrides.kv;
  const doh = createDohKeyResolver();
  const resolver: DkimKeyResolver =
    overrides.resolver ??
    (async (domain, selector) => {
      if (config.demo && domain === DEMO_DKIM_DOMAIN && selector === DEMO_DKIM_SELECTOR)
        return (await getDemoSigner(env, kv)).publicKey;
      return doh(domain, selector);
    });
  return {
    env,
    db: getDb(env.DB),
    config,
    runtime: getChainRuntime(env, overrides.clock),
    kv,
    resolver,
    gmail: overrides.gmail ?? createGmailClient({ fetcher: fetch }),
    publisher: overrides.publisher ?? getDealPublisher(env),
  };
}

/** Server-side time decisions use the chain clock so simulator time control and chain time agree. */
export async function chainNowMs(services: Pick<Services, "runtime">): Promise<number> {
  return (await services.runtime.adapter.now()) * 1000;
}
