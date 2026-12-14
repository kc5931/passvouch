import type { ClientContext } from "@orpc/client";
import { createRouterClient } from "@orpc/server";
import { nanoid } from "nanoid";

import { schema } from "../db";
import { createTestDb } from "../db/test-db";
import type { TestDb } from "../db/test-db";
import { buildFixtureSet } from "../lib/zkemail/fixtures";
import type { FixtureSet } from "../lib/zkemail/fixtures";
import { DEMO_DKIM_DOMAIN } from "../lib/zkemail/parsers";
import type { DkimKeyResolver } from "../lib/zkemail/types";
import { ManualSimClock } from "../server/chain/simulator/adapter";
import type { SessionUser } from "../server/deals/common";
import type { DealPublisher } from "../server/deals/notify";
import { getDemoSigner } from "../server/email/demo-generator";
import type { PassVouchEnv } from "../server/env";
import { createServices } from "../server/services";
import type { KvLike, Services } from "../server/services";
import type { RequestContext } from "./context";
import { router } from "./router";

/** Test-only: a migrated in-memory D1, the simulator on a manual clock, and in-process oRPC clients. */

export const FIXTURE_SIGNED_AT = 1_777_000_000;
export const BUYER_TRANSFER_EMAIL = "fan.buyer@example.com";
export const PRICE_CENTS = 25_000;

export class MemoryKv implements KvLike {
  readonly entries = new Map<string, string>();

  async get(key: string): Promise<string | null> {
    return this.entries.get(key) ?? null;
  }

  async put(key: string, value: string): Promise<void> {
    this.entries.set(key, value);
  }
}

export class RecordingPublisher implements DealPublisher {
  readonly published: { dealId: string; seq: number }[] = [];

  async publish(dealId: string, seq: number): Promise<void> {
    this.published.push({ dealId, seq });
  }
}

export type TestClient = ReturnType<typeof createRouterClient<typeof router, ClientContext>>;

export interface Backend {
  fixtures: FixtureSet;
  testDb: TestDb;
  clock: ManualSimClock;
  services: Services;
  publisher: RecordingPublisher;
  kv: MemoryKv;
  user(name: string, email?: string): Promise<SessionUser>;
  clientFor(user: SessionUser | null): TestClient;
}

export function emlInput(raw: string, name = "email.eml") {
  return { source: "eml" as const, file: new File([raw], name, { type: "message/rfc822" }) };
}

export async function createBackend(fixtures?: FixtureSet): Promise<Backend> {
  const resolvedFixtures = fixtures ?? (await buildFixtureSet(FIXTURE_SIGNED_AT));
  const testDb = createTestDb();
  const clock = new ManualSimClock(FIXTURE_SIGNED_AT + 10);
  const publisher = new RecordingPublisher();
  const kv = new MemoryKv();
  const env: PassVouchEnv = { DB: testDb.d1 };
  const resolver: DkimKeyResolver = async (domain, selector) =>
    domain === DEMO_DKIM_DOMAIN
      ? (await getDemoSigner(env, kv)).publicKey
      : resolvedFixtures.resolver(domain, selector);
  const services = createServices(env, {
    clock,
    resolver,
    publisher,
    kv,
  });
  return {
    fixtures: resolvedFixtures,
    testDb,
    clock,
    services,
    publisher,
    kv,
    async user(name, email = `${name.toLowerCase()}@users.example.com`) {
      const id = nanoid();
      await services.db.insert(schema.user).values({ id, name, email });
      return { id, name, email, image: null };
    },
    clientFor(user) {
      const context: RequestContext = { services, user };
      return createRouterClient(router, { context });
    },
  };
}
