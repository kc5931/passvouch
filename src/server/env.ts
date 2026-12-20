import { isHex } from "viem";

import { TIMER_PROFILES } from "../shared/deal-status";
import type { TimerProfile, TimerProfileName } from "../shared/deal-status";
import type { Address, ChainId, ChainKind, Hex } from "./chain/adapter";
import { asAddress } from "./chain/brands";

/** Worker bindings plus the frozen environment names. */
export interface PassVouchEnv {
  DB: D1Database;
  CACHE?: KVNamespace;
  DEAL_HUB?: DurableObjectNamespace;
  PASSVOUCH_CHAIN?: string;
  PASSVOUCH_STAGING?: string;
  WALLET_MASTER_KEY?: string;
  AUTH_LIMIT?: RateLimit;
  RPC_LIMIT?: RateLimit;
  PASSVOUCH_TIMER_PROFILE?: string;
  PASSVOUCH_DEMO?: string;
  BASE_RPC_URL?: string;
  BASE_SECONDARY_RPC_URL?: string;
  ESCROW_ADDRESS?: string;
  TOKEN_ADDRESS?: string;
  CDP_API_KEY_ID?: string;
  CDP_API_KEY_SECRET?: string;
  CDP_WALLET_SECRET?: string;
  CDP_PAYMASTER_URL?: string;
  ATTESTER_PRIVATE_KEY?: string;
  /**
   * Funds gas, mints `TestUSD`, and relays keepers for the JSON-RPC adapter (Anvil, Base Sepolia
   * without CDP).
   */
  DEPLOYER_PRIVATE_KEY?: string;
  /** Alias for `DEPLOYER_PRIVATE_KEY`. */
  TESTNET_PRIVATE_KEY?: string;
  DEMO_DKIM_PRIVATE_KEY?: string;
  FEE_RECIPIENT?: string;
  BETTER_AUTH_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APPLE_CLIENT_ID?: string;
  APPLE_CLIENT_SECRET?: string;
  PUBLIC_APP_URL?: string;
}

export type ChainSetting = "simulator" | "anvil" | "base-sepolia" | "base";

export interface AppConfig {
  chain: ChainSetting;
  chainKind: ChainKind;
  chainId: ChainId;
  timerProfile: TimerProfileName;
  timers: TimerProfile;
  /** Demo personas, the demo sender and sample-email generation. Never true on Base mainnet. */
  demo: boolean;
  staging: boolean;
  publicAppUrl: string;
  feeRecipient: Address | null;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const CHAINS: Record<ChainSetting, { kind: ChainKind; id: ChainId }> = {
  simulator: { kind: "local-simulator", id: 31337 },
  anvil: { kind: "local-simulator", id: 31337 },
  "base-sepolia": { kind: "base-sepolia", id: 84532 },
  base: { kind: "base-mainnet", id: 8453 },
};

function parseChain(value: string | undefined): ChainSetting {
  if (value === undefined || value === "") return "simulator";
  if (value === "simulator" || value === "anvil" || value === "base-sepolia" || value === "base")
    return value;
  throw new ConfigError(
    `PASSVOUCH_CHAIN must be simulator, anvil, base-sepolia or base, got "${value}"`,
  );
}

function isLocalChain(chain: ChainSetting): boolean {
  return chain === "simulator" || chain === "anvil";
}

function parseTimerProfile(value: string | undefined, chain: ChainSetting): TimerProfileName {
  if (value === undefined || value === "") return isLocalChain(chain) ? "demo" : "standard";
  if (value === "standard" || value === "demo") return value;
  throw new ConfigError(`PASSVOUCH_TIMER_PROFILE must be standard or demo, got "${value}"`);
}

function parseDemo(value: string | undefined, chain: ChainSetting): boolean {
  if (value === undefined || value === "") return isLocalChain(chain);
  if (value === "0" || value === "1") return value === "1";
  throw new ConfigError(`PASSVOUCH_DEMO must be 0 or 1, got "${value}"`);
}

/** Resolves defaults and refuses demo timers or demo mode on Base mainnet. */
export function getConfig(env: PassVouchEnv): AppConfig {
  const chain = parseChain(env.PASSVOUCH_CHAIN);
  const timerProfile = parseTimerProfile(env.PASSVOUCH_TIMER_PROFILE, chain);
  const demo = parseDemo(env.PASSVOUCH_DEMO, chain);
  const { kind, id } = CHAINS[chain];
  const staging = env.PASSVOUCH_STAGING === "1";
  if (staging && (chain !== "base-sepolia" || !demo))
    throw new ConfigError("Public staging requires Base Sepolia with sample tickets");
  if (id === 8453 && timerProfile === "demo")
    throw new ConfigError("Demo timers are not allowed on Base mainnet");
  if (id === 8453 && demo) throw new ConfigError("Demo mode is not allowed on Base mainnet");
  return {
    chain,
    staging,
    chainKind: kind,
    chainId: id,
    timerProfile,
    timers: TIMER_PROFILES[timerProfile],
    demo,
    publicAppUrl: env.PUBLIC_APP_URL ?? "https://passvouch.localhost",
    feeRecipient: env.FEE_RECIPIENT ? asAddress(env.FEE_RECIPIENT) : null,
  };
}

export function requireSetting(env: PassVouchEnv, name: keyof PassVouchEnv): string {
  const value = env[name];
  if (typeof value !== "string" || value === "") throw new ConfigError(`${name} is not set`);
  return value;
}

export function requireHex(env: PassVouchEnv, name: keyof PassVouchEnv): Hex {
  const value = requireSetting(env, name);
  if (!isHex(value, { strict: true }))
    throw new ConfigError(`${name} must be a 0x-prefixed hex string`);
  return value;
}

/** The Worker environment. Local dev also runs inside workerd through `@cloudflare/vite-plugin`. */
export async function getEnv(): Promise<PassVouchEnv> {
  const { env } = await import("cloudflare:workers");
  // the generated `Cloudflare.Env` does not declare secrets set through `wrangler secret put`
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return env as unknown as PassVouchEnv;
}
