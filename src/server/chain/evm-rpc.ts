// viem generics cannot express a dynamic `functionName`; receipt polling is sequential on purpose
/* oxlint-disable max-lines, typescript/no-unsafe-type-assertion, eslint/no-await-in-loop */
import {
  BaseError,
  ContractFunctionRevertedError,
  concat,
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  fallback,
  http,
  keccak256,
  stringToHex,
} from "viem";
import type { Log, PublicClient, TransactionReceipt, WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";
import { baseSepolia, foundry } from "viem/chains";

import {
  acceptNullifier,
  buyerEmailCommitment,
  computeDealId,
  listingNullifier,
} from "../../shared/commitments";
import type { ChainScope } from "../../shared/commitments";
import { passVouchEscrowAbi, testUsdAbi } from "./abi";
import { ChainUnavailableError, EscrowRevertError } from "./adapter";
import type {
  Actor,
  Address,
  ChainKind,
  EscrowAdapter,
  EscrowLog,
  Hex,
  Hex32,
  OnchainDeal,
  TimerConfig,
  TxOutcome,
  UserId,
  WalletProvider,
} from "./adapter";
import { decodeEscrowLogs, toOnchainDeal } from "./base-events";
import { asAddress, asHex32 } from "./brands";

export type JsonRpcChainId = 31_337 | 84_532;

export interface JsonRpcAdapterConfig {
  /** Local Anvil (31337) or Base Sepolia (84532). Base mainnet is rejected at construction. */
  chainId: JsonRpcChainId;
  rpcUrl: string;
  secondaryRpcUrl?: string;
  escrowAddress: Address;
  tokenAddress: Address;
  /**
   * Funds user gas, holds the `TestUSD` minter role, and relays `finalizeClaim` and
   * `refundExpired`.
   */
  deployerPrivateKey: Hex;
  /** Seed for per-user EOAs. Defaults to the deployer key, so one secret recovers every wallet. */
  walletMasterKey?: Hex;
  /** A user EOA below this balance is topped up before it sends. */
  gasFloorWei?: bigint;
  /** Balance a topped-up EOA ends with. */
  gasTargetWei?: bigint;
}

const GAS_DEFAULTS: Record<JsonRpcChainId, { floor: bigint; target: bigint }> = {
  31_337: { floor: 5_000_000_000_000_000n, target: 10_000_000_000_000_000n },
  84_532: { floor: 200_000_000_000_000n, target: 500_000_000_000_000n },
};

const WALLET_DOMAIN = "PassVouch.EoaWallet.v1";

/** Escrow writes by name with their positional argument tuples. */
interface EscrowWrites {
  openDeal: readonly [Hex32, bigint, Hex];
  openDealWithWindow: readonly [Hex32, bigint, bigint, Hex];
  fund: readonly [Hex32, Hex32, Hex32];
  markTransferred: readonly [Hex32];
  confirmReceived: readonly [Hex32];
  claimWithProof: readonly [Hex32, Hex];
  disputeWithProof: readonly [Hex32, Hex];
  cancelListing: readonly [Hex32];
  refundBuyer: readonly [Hex32];
  finalizeClaim: readonly [Hex32];
  refundExpired: readonly [Hex32];
  withdraw: readonly [];
}

/** Walks a viem error chain for a decoded custom error from the escrow ABI. */
export function decodeRevert(error: unknown): EscrowRevertError | null {
  if (!(error instanceof BaseError)) return null;
  const revert = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
  if (!(revert instanceof ContractFunctionRevertedError) || !revert.data) return null;
  return new EscrowRevertError(revert.data.errorName, revert.data.args ?? []);
}

/**
 * Workers-safe `EscrowAdapter` over plain JSON-RPC for local Anvil and Base Sepolia without CDP.
 * Every user gets a deterministic EOA derived from the master key and the user id. The deployer key
 * tops up gas, mints `TestUSD`, and relays keeper calls. All transactions are real, signed, and
 * broadcast with viem.
 */
export class JsonRpcEscrowAdapter implements EscrowAdapter, WalletProvider {
  readonly kind: ChainKind;
  readonly chainId: JsonRpcChainId;
  readonly escrowAddress: Address;
  readonly wallets: WalletProvider = this;
  readonly deployerAddress: Address;
  private readonly publicClient: PublicClient;
  private readonly walletClient: WalletClient;
  private readonly deployer: PrivateKeyAccount;
  private readonly masterKey: Hex;
  private readonly token: Address;
  private readonly gasFloor: bigint;
  private readonly gasTarget: bigint;
  private readonly lanes = new Map<string, Promise<unknown>>();
  private timers: Promise<TimerConfig> | null = null;
  private verifier: Promise<Address> | null = null;
  private chainChecked: Promise<void> | null = null;
  private lastBlockTimestamp = 0;

  constructor(private readonly config: JsonRpcAdapterConfig) {
    if (this.config.chainId !== 31_337 && this.config.chainId !== 84_532)
      throw new Error("JsonRpcEscrowAdapter only supports Anvil (31337) and Base Sepolia (84532)");
    this.chainId = config.chainId;
    this.kind = config.chainId === 84_532 ? "base-sepolia" : "local-simulator";
    this.escrowAddress = asAddress(config.escrowAddress);
    this.token = asAddress(config.tokenAddress);
    this.deployer = privateKeyToAccount(config.deployerPrivateKey);
    this.deployerAddress = asAddress(this.deployer.address);
    this.masterKey = config.walletMasterKey ?? config.deployerPrivateKey;
    this.gasFloor = config.gasFloorWei ?? GAS_DEFAULTS[config.chainId].floor;
    this.gasTarget = config.gasTargetWei ?? GAS_DEFAULTS[config.chainId].target;
    const chain = config.chainId === 84_532 ? baseSepolia : foundry;
    const transport = config.secondaryRpcUrl
      ? fallback([http(config.rpcUrl), http(config.secondaryRpcUrl)])
      : http(config.rpcUrl);
    this.publicClient = createPublicClient({ chain, transport }) as PublicClient;
    this.walletClient = createWalletClient({ chain, transport });
  }

  private get scope(): ChainScope {
    return { chainId: this.chainId, escrowAddress: this.escrowAddress };
  }

  /** Latest chain time this adapter has seen, in seconds. Zero before the first read. */
  knownChainTime(): number {
    return this.lastBlockTimestamp;
  }

  timerConfig(): Promise<TimerConfig> {
    this.timers ??= this.publicClient
      .readContract({
        address: this.escrowAddress,
        abi: passVouchEscrowAbi,
        functionName: "timerConfig",
      })
      .then((raw) => ({
        transferWindow: Number(raw.transferWindow),
        inspectWindow: Number(raw.inspectWindow),
        challengeWindow: Number(raw.challengeWindow),
        settlementGrace: Number(raw.settlementGrace),
        maxClockSkew: Number(raw.maxClockSkew),
      }))
      .catch((error: unknown) => {
        this.timers = null;
        throw error;
      });
    return this.timers;
  }

  /** The `AttestedDkimVerifier` the escrow trusts, the EIP-712 `verifyingContract`. */
  verifierAddress(): Promise<Address> {
    this.verifier ??= this.publicClient
      .readContract({
        address: this.escrowAddress,
        abi: passVouchEscrowAbi,
        functionName: "verifier",
      })
      .then((address) => asAddress(address))
      .catch((error: unknown) => {
        this.verifier = null;
        throw error;
      });
    return this.verifier;
  }

  computeDealId(seller: Address, ref: Hex32): Hex32 {
    return computeDealId(this.scope, asAddress(seller), ref);
  }

  buyerEmailCommitment(dealId: Hex32, buyerEmailHash: Hex32): Hex32 {
    return buyerEmailCommitment(this.scope, dealId, buyerEmailHash);
  }

  listingNullifier(seatHash: Hex32, ownerEmailHash: Hex32): Hex32 {
    return listingNullifier(this.scope, seatHash, ownerEmailHash);
  }

  acceptNullifier(emailNullifier: Hex32): Hex32 {
    return acceptNullifier(this.scope, emailNullifier);
  }

  private accountOf(userId: string): PrivateKeyAccount {
    return privateKeyToAccount(
      keccak256(concat([this.masterKey, stringToHex(`${WALLET_DOMAIN}|${userId}`)])),
    );
  }

  private actorAccount(actor: Actor): PrivateKeyAccount {
    const account = this.accountOf(actor.userId);
    if (account.address.toLowerCase() !== actor.address.toLowerCase())
      throw new Error("actor address does not match the derived wallet");
    return account;
  }

  async ensureWallet(userId: UserId) {
    return {
      address: asAddress(this.accountOf(userId).address),
      kind: "simulated" as const,
      providerAccountRef: null,
    };
  }

  async getTokenBalance(address: Address): Promise<bigint> {
    return this.publicClient.readContract({
      address: this.token,
      abi: testUsdAbi,
      functionName: "balanceOf",
      args: [address],
    });
  }

  async mintTestFunds(to: Address, units: bigint): Promise<TxOutcome> {
    const data = encodeFunctionData({ abi: testUsdAbi, functionName: "mint", args: [to, units] });
    return this.outcomeOf(await this.broadcast(this.deployer, { to: this.token, data }));
  }

  /** Refuses to send when the node is not the chain this adapter was configured for. */
  private assertChain(): Promise<void> {
    this.chainChecked ??= this.publicClient
      .getChainId()
      .then((remote) => {
        if (remote === this.chainId) return;
        throw new Error(`RPC reports chain ${remote}, adapter is configured for ${this.chainId}`);
      })
      .catch((error: unknown) => {
        this.chainChecked = null;
        throw error;
      });
    return this.chainChecked;
  }

  /** Runs tasks for one sender in order so nonces never race. */
  private serialize<T>(sender: Address, task: () => Promise<T>): Promise<T> {
    const key = sender.toLowerCase();
    const run = (this.lanes.get(key) ?? Promise.resolve()).then(task, task);
    this.lanes.set(
      key,
      run.catch(() => undefined),
    );
    return run;
  }

  private broadcast(
    account: PrivateKeyAccount,
    tx: { to: Address; data?: Hex; value?: bigint },
  ): Promise<TransactionReceipt> {
    return this.serialize(asAddress(account.address), async () => {
      await this.assertChain();
      const hash = await this.walletClient.sendTransaction({ account, ...tx } as never);
      const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success")
        throw new ChainUnavailableError("transaction reverted on chain");
      return receipt;
    });
  }

  private async ensureGas(account: PrivateKeyAccount): Promise<void> {
    if (account.address === this.deployer.address) return;
    const balance = await this.publicClient.getBalance({ address: account.address });
    if (balance >= this.gasFloor) return;
    await this.broadcast(this.deployer, {
      to: asAddress(account.address),
      value: this.gasTarget - balance,
    });
  }

  private async outcomeOf(receipt: TransactionReceipt): Promise<TxOutcome> {
    const block = await this.publicClient.getBlock({ blockNumber: receipt.blockNumber });
    this.lastBlockTimestamp = Math.max(this.lastBlockTimestamp, Number(block.timestamp));
    const logs = decodeEscrowLogs(
      receipt.logs.filter((log) => log.address.toLowerCase() === this.escrowAddress),
      new Map([[block.number, Number(block.timestamp)]]),
    );
    return { txHash: asHex32(receipt.transactionHash), blockNumber: receipt.blockNumber, logs };
  }

  /** Simulates from the sender so custom errors surface as `EscrowRevertError`, then broadcasts. */
  private async write<K extends keyof EscrowWrites>(
    account: PrivateKeyAccount,
    functionName: K,
    args: EscrowWrites[K],
  ): Promise<TxOutcome> {
    const request = { abi: passVouchEscrowAbi, functionName, args } as never;
    try {
      await this.publicClient.simulateContract({
        account,
        address: this.escrowAddress,
        ...(request as object),
      } as never);
    } catch (error) {
      throw decodeRevert(error) ?? error;
    }
    await this.ensureGas(account);
    const data = encodeFunctionData(request);
    return this.outcomeOf(await this.broadcast(account, { to: this.escrowAddress, data }));
  }

  openDeal(
    actor: Actor,
    p: { ref: Hex32; amount: bigint; proof: Hex; transferWindowSeconds?: number },
  ) {
    if (p.transferWindowSeconds !== undefined)
      return this.write(this.actorAccount(actor), "openDealWithWindow", [
        p.ref,
        p.amount,
        BigInt(p.transferWindowSeconds),
        p.proof,
      ]);
    return this.write(this.actorAccount(actor), "openDeal", [p.ref, p.amount, p.proof]);
  }

  async fund(
    actor: Actor,
    p: { dealId: Hex32; amount: bigint; buyerEmailCommitment: Hex32; recipientHintHash: Hex32 },
  ) {
    const account = this.actorAccount(actor);
    const allowance = await this.publicClient.readContract({
      address: this.token,
      abi: testUsdAbi,
      functionName: "allowance",
      args: [account.address, this.escrowAddress],
    });
    if (allowance < p.amount) {
      await this.ensureGas(account);
      const data = encodeFunctionData({
        abi: testUsdAbi,
        functionName: "approve",
        args: [this.escrowAddress, p.amount],
      });
      await this.broadcast(account, { to: this.token, data });
    }
    return this.write(account, "fund", [p.dealId, p.buyerEmailCommitment, p.recipientHintHash]);
  }

  markTransferred(actor: Actor, dealId: Hex32) {
    return this.write(this.actorAccount(actor), "markTransferred", [dealId]);
  }

  confirmReceived(actor: Actor, dealId: Hex32) {
    return this.write(this.actorAccount(actor), "confirmReceived", [dealId]);
  }

  claimWithProof(actor: Actor, p: { dealId: Hex32; proof: Hex }) {
    return this.write(this.actorAccount(actor), "claimWithProof", [p.dealId, p.proof]);
  }

  disputeWithProof(actor: Actor, p: { dealId: Hex32; proof: Hex }) {
    return this.write(this.actorAccount(actor), "disputeWithProof", [p.dealId, p.proof]);
  }

  cancelListing(actor: Actor, dealId: Hex32) {
    return this.write(this.actorAccount(actor), "cancelListing", [dealId]);
  }

  refundBuyer(actor: Actor, dealId: Hex32) {
    return this.write(this.actorAccount(actor), "refundBuyer", [dealId]);
  }

  finalizeClaim(dealId: Hex32) {
    return this.write(this.deployer, "finalizeClaim", [dealId]);
  }

  refundExpired(dealId: Hex32) {
    return this.write(this.deployer, "refundExpired", [dealId]);
  }

  withdraw(actor: Actor) {
    return this.write(this.actorAccount(actor), "withdraw", []);
  }

  async getDeal(dealId: Hex32): Promise<OnchainDeal | null> {
    const raw = await this.publicClient.readContract({
      address: this.escrowAddress,
      abi: passVouchEscrowAbi,
      functionName: "getDeal",
      args: [dealId],
    });
    const deal = toOnchainDeal(raw);
    return deal.state === 0 ? null : deal;
  }

  async getLogs(fromBlock: bigint, toBlock: bigint | "latest") {
    const upper =
      toBlock === "latest" ? await this.publicClient.getBlockNumber({ cacheTime: 0 }) : toBlock;
    if (upper < fromBlock) return { logs: [] as EscrowLog[], toBlock: upper };
    // Base's public RPC rejects eth_getLogs ranges larger than 200 blocks.
    const batchSize = this.chainId === 84_532 ? 200n : upper - fromBlock + 1n;
    const raw: Log[] = [];
    for (let start = fromBlock; start <= upper; start += batchSize) {
      const end = start + batchSize - 1n;
      const page = await this.publicClient.getLogs({
        address: this.escrowAddress,
        fromBlock: start,
        toBlock: end < upper ? end : upper,
      });
      raw.push(...page);
    }
    const blocks = new Map<bigint, number>();
    for (const number of new Set(raw.map((log) => log.blockNumber)))
      if (number !== null)
        blocks.set(
          number,
          Number((await this.publicClient.getBlock({ blockNumber: number })).timestamp),
        );
    return { logs: decodeEscrowLogs(raw, blocks), toBlock: upper };
  }

  async headBlock(): Promise<bigint> {
    return this.publicClient.getBlockNumber({ cacheTime: 0 });
  }

  async now(): Promise<number> {
    const block = await this.publicClient.getBlock();
    const timestamp = Number(block.timestamp);
    this.lastBlockTimestamp = Math.max(this.lastBlockTimestamp, timestamp);
    return timestamp;
  }
}
