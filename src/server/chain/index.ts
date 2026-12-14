import { Temporal } from "temporal-polyfill";

import { getDb } from "../../db";
import { AttestedDkimProver } from "../email/prover";
import type { EmailProver } from "../email/prover";
import { getConfig, requireHex, requireSetting } from "../env";
import type { AppConfig, PassVouchEnv } from "../env";
import type { EscrowAdapter } from "./adapter";
import { BaseSepoliaEscrowAdapter } from "./base-sepolia";
import { asAddress } from "./brands";
import { LocalSimulatorEscrowAdapter, SIM_ESCROW_ADDRESS } from "./simulator/adapter";
import type { SimClock } from "./simulator/adapter";

export interface ChainRuntime {
  config: AppConfig;
  adapter: EscrowAdapter;
  prover: EmailProver;
  /** Present only for the local simulator; exposes the injectable clock. */
  simulator: LocalSimulatorEscrowAdapter | null;
}

const runtimes = new WeakMap<object, ChainRuntime>();

function buildSimulator(env: PassVouchEnv, config: AppConfig, clock?: SimClock): ChainRuntime {
  const attesterKey = env.ATTESTER_PRIVATE_KEY
    ? requireHex(env, "ATTESTER_PRIVATE_KEY")
    : undefined;
  const simulator = new LocalSimulatorEscrowAdapter({
    db: getDb(env.DB),
    clock,
    timers: config.timers,
    attesterKey,
    feeRecipient: config.feeRecipient ?? undefined,
  });
  const prover = new AttestedDkimProver({
    chainId: simulator.chainId,
    verifier: SIM_ESCROW_ADDRESS,
    attesterKey,
    nowSeconds: () => simulator.clock.now(),
    verifierKind: "SIMULATED",
  });
  return { config, adapter: simulator, prover, simulator };
}

function buildBase(env: PassVouchEnv, config: AppConfig): ChainRuntime {
  const escrowAddress = asAddress(requireHex(env, "ESCROW_ADDRESS"));
  const adapter = new BaseSepoliaEscrowAdapter({
    chainId: config.chainId === 8453 ? 8453 : 84532,
    rpcUrl: requireSetting(env, "BASE_RPC_URL"),
    escrowAddress,
    tokenAddress: asAddress(requireHex(env, "TOKEN_ADDRESS")),
    cdp: {
      apiKeyId: requireSetting(env, "CDP_API_KEY_ID"),
      apiKeySecret: requireSetting(env, "CDP_API_KEY_SECRET"),
      walletSecret: requireSetting(env, "CDP_WALLET_SECRET"),
      paymasterUrl: env.CDP_PAYMASTER_URL,
    },
  });
  const prover = new AttestedDkimProver({
    chainId: adapter.chainId,
    verifier: () => adapter.verifierAddress(),
    attesterKey: requireHex(env, "ATTESTER_PRIVATE_KEY"),
    nowSeconds: () => Math.floor(Temporal.Now.instant().epochMilliseconds / 1000),
  });
  return { config, adapter, prover, simulator: null };
}

/** Lazy per-isolate runtime. `clock` only applies to the simulator and only on first creation. */
export function getChainRuntime(env: PassVouchEnv, clock?: SimClock): ChainRuntime {
  const cached = runtimes.get(env.DB);
  if (cached) return cached;
  const config = getConfig(env);
  const runtime =
    config.chain === "simulator" ? buildSimulator(env, config, clock) : buildBase(env, config);
  runtimes.set(env.DB, runtime);
  return runtime;
}

export function getEscrowAdapter(env: PassVouchEnv): EscrowAdapter {
  return getChainRuntime(env).adapter;
}
