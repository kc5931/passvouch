import { Temporal } from "temporal-polyfill";

import { getDb } from "../../db";
import { AttestedDkimProver } from "../email/prover";
import type { EmailProver } from "../email/prover";
import { ConfigError, getConfig, requireHex, requireSetting } from "../env";
import type { AppConfig, PassVouchEnv } from "../env";
import type { EscrowAdapter, Hex } from "./adapter";
import { BaseSepoliaEscrowAdapter } from "./base-sepolia";
import { asAddress } from "./brands";
import { JsonRpcEscrowAdapter } from "./evm-rpc";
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

const ANVIL_RPC_URL = "http://127.0.0.1:8545";

function deployerKeyOf(env: PassVouchEnv): Hex | null {
  if (env.DEPLOYER_PRIVATE_KEY) return requireHex(env, "DEPLOYER_PRIVATE_KEY");
  if (env.TESTNET_PRIVATE_KEY) return requireHex(env, "TESTNET_PRIVATE_KEY");
  return null;
}

/** Local Anvil, or Base Sepolia when a deployer key is set and CDP is not. Never Base mainnet. */
function usesJsonRpc(env: PassVouchEnv, config: AppConfig): boolean {
  if (config.chain === "anvil") return true;
  return config.chain === "base-sepolia" && !env.CDP_API_KEY_ID && deployerKeyOf(env) !== null;
}

function buildJsonRpc(env: PassVouchEnv, config: AppConfig): ChainRuntime {
  const chainId = config.chainId;
  if (chainId !== 31_337 && chainId !== 84_532)
    throw new ConfigError("The JSON-RPC adapter runs only on Anvil or Base Sepolia");
  const deployerKey = deployerKeyOf(env);
  if (!deployerKey) throw new ConfigError("DEPLOYER_PRIVATE_KEY is not set");
  const adapter = new JsonRpcEscrowAdapter({
    chainId,
    rpcUrl:
      config.chain === "anvil"
        ? (env.BASE_RPC_URL ?? ANVIL_RPC_URL)
        : requireSetting(env, "BASE_RPC_URL"),
    escrowAddress: asAddress(requireHex(env, "ESCROW_ADDRESS")),
    tokenAddress: asAddress(requireHex(env, "TOKEN_ADDRESS")),
    deployerPrivateKey: deployerKey,
    ...(config.staging
      ? {
          ...(env.BASE_SECONDARY_RPC_URL && { secondaryRpcUrl: env.BASE_SECONDARY_RPC_URL }),
          walletMasterKey: requireHex(env, "WALLET_MASTER_KEY"),
          gasFloorWei: 10_000_000_000_000n,
          gasTargetWei: 30_000_000_000_000n,
        }
      : {}),
  });
  const prover = new AttestedDkimProver({
    chainId: adapter.chainId,
    verifier: () => adapter.verifierAddress(),
    // `Deploy.s.sol` makes the deployer the attester on Anvil
    attesterKey:
      config.chain === "anvil" && !env.ATTESTER_PRIVATE_KEY
        ? deployerKey
        : requireHex(env, "ATTESTER_PRIVATE_KEY"),
    // Anvil may run behind the wall clock, so an attestation must outlive both clocks
    nowSeconds: () =>
      Math.max(
        adapter.knownChainTime(),
        Math.floor(Temporal.Now.instant().epochMilliseconds / 1000),
      ),
  });
  return { config, adapter, prover, simulator: null };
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

function buildRuntime(env: PassVouchEnv, config: AppConfig, clock?: SimClock): ChainRuntime {
  if (config.chain === "simulator") return buildSimulator(env, config, clock);
  return usesJsonRpc(env, config) ? buildJsonRpc(env, config) : buildBase(env, config);
}

/** Lazy per-isolate runtime. `clock` only applies to the simulator and only on first creation. */
export function getChainRuntime(env: PassVouchEnv, clock?: SimClock): ChainRuntime {
  const cached = runtimes.get(env.DB);
  if (cached) return cached;
  const config = getConfig(env);
  const runtime = buildRuntime(env, config, clock);
  runtimes.set(env.DB, runtime);
  return runtime;
}

export function getEscrowAdapter(env: PassVouchEnv): EscrowAdapter {
  return getChainRuntime(env).adapter;
}
