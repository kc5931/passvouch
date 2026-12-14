// viem generics cannot express a dynamic `functionName`; receipt polling is sequential on purpose
/* oxlint-disable max-lines, typescript/no-unsafe-type-assertion, eslint/no-await-in-loop */
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  encodeFunctionData,
  http,
} from "viem";
import type { PublicClient } from "viem";
import { base, baseSepolia } from "viem/chains";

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
  ChainId,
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
import { CdpClient, CdpError, cdpAccountName } from "./cdp";
import type { CdpCall } from "./cdp";

export interface BaseAdapterConfig {
  chainId: 84532 | 8453;
  rpcUrl: string;
  escrowAddress: Address;
  tokenAddress: Address;
  cdp: { apiKeyId: string; apiKeySecret: string; walletSecret: string; paymasterUrl?: string };
}

const RELAYER_KEY = "passvouch-relayer";

function networkOf(chainId: ChainId): "base-sepolia" | "base" {
  return chainId === 8453 ? "base" : "base-sepolia";
}

/** Walks a viem error chain for a decoded custom error from the escrow ABI. */
function revertFrom(error: unknown): EscrowRevertError | null {
  if (!(error instanceof BaseError)) return null;
  const revert = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
  if (!(revert instanceof ContractFunctionRevertedError) || !revert.data) return null;
  return new EscrowRevertError(revert.data.errorName, revert.data.args ?? []);
}

/**
 * Workers-safe `EscrowAdapter` for Base Sepolia (and Base): viem public client for reads and
 * simulation, CDP v2 smart accounts with a paymaster for sponsored writes.
 */
export class BaseSepoliaEscrowAdapter implements EscrowAdapter, WalletProvider {
  readonly kind: "base-sepolia" | "base-mainnet";
  readonly chainId: ChainId;
  readonly escrowAddress: Address;
  readonly wallets: WalletProvider = this;
  private readonly client: PublicClient;
  private readonly cdp: CdpClient;
  private readonly token: Address;
  private timers: Promise<TimerConfig> | null = null;
  private relayer: Promise<Address> | null = null;
  private verifier: Promise<Address> | null = null;

  constructor(private readonly config: BaseAdapterConfig) {
    this.chainId = config.chainId;
    this.kind = config.chainId === 8453 ? "base-mainnet" : "base-sepolia";
    this.escrowAddress = asAddress(config.escrowAddress);
    this.token = asAddress(config.tokenAddress);
    this.client = createPublicClient({
      chain: config.chainId === 8453 ? base : baseSepolia,
      transport: http(config.rpcUrl),
      cacheTime: 0,
    }) as PublicClient;
    this.cdp = new CdpClient({
      apiKeyId: config.cdp.apiKeyId,
      apiKeySecret: config.cdp.apiKeySecret,
      walletSecret: config.cdp.walletSecret,
      paymasterUrl: config.cdp.paymasterUrl,
    });
  }

  private get scope(): ChainScope {
    return { chainId: this.chainId, escrowAddress: this.escrowAddress };
  }

  timerConfig(): Promise<TimerConfig> {
    this.timers ??= this.client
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
      }));
    return this.timers;
  }

  /** The `AttestedDkimVerifier` the escrow trusts, the EIP-712 `verifyingContract`. */
  verifierAddress(): Promise<Address> {
    this.verifier ??= this.client
      .readContract({
        address: this.escrowAddress,
        abi: passVouchEscrowAbi,
        functionName: "verifier",
      })
      .then((address) => asAddress(address));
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

  async ensureWallet(userId: UserId) {
    const owner = await this.cdp.ensureOwner(await cdpAccountName("pvo", userId));
    const address = await this.cdp.ensureSmartAccount(await cdpAccountName("pvs", userId), owner);
    return {
      address: asAddress(address),
      kind: "cdp_smart_account" as const,
      providerAccountRef: owner,
    };
  }

  async getTokenBalance(address: Address): Promise<bigint> {
    return this.client.readContract({
      address: this.token,
      abi: testUsdAbi,
      functionName: "balanceOf",
      args: [address],
    });
  }

  private relayerAddress(): Promise<Address> {
    this.relayer ??= (async () => {
      const owner = await this.cdp.ensureOwner(await cdpAccountName("pvo", RELAYER_KEY));
      return this.cdp.ensureSmartAccount(await cdpAccountName("pvs", RELAYER_KEY), owner);
    })();
    return this.relayer;
  }

  async mintTestFunds(to: Address, units: bigint): Promise<TxOutcome> {
    if (this.chainId === 8453) throw new Error("Test funds cannot be minted on Base mainnet");
    const data = encodeFunctionData({ abi: testUsdAbi, functionName: "mint", args: [to, units] });
    return this.submit(await this.relayerAddress(), [{ to: this.token, value: 0n, data }]);
  }

  private async submit(sender: Address, calls: CdpCall[]): Promise<TxOutcome> {
    let hash: Hex;
    try {
      hash = await this.cdp.sendCalls(sender, networkOf(this.chainId), calls);
    } catch (error) {
      if (error instanceof CdpError || error instanceof ChainUnavailableError) throw error;
      throw new ChainUnavailableError(error instanceof Error ? error.message : "chain unavailable");
    }
    const receipt = await this.client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success")
      throw new ChainUnavailableError("transaction reverted on chain");
    const block = await this.client.getBlock({ blockNumber: receipt.blockNumber });
    const logs = decodeEscrowLogs(
      receipt.logs.filter((log) => log.address.toLowerCase() === this.escrowAddress),
      new Map([[block.number, Number(block.timestamp)]]),
    );
    return { txHash: asHex32(hash), blockNumber: receipt.blockNumber, logs };
  }

  /** Simulates from the sender so custom errors surface as `EscrowRevertError`, then sends the call. */
  private async write(
    sender: Address,
    functionName: string,
    args: readonly unknown[],
  ): Promise<TxOutcome> {
    const request = { abi: passVouchEscrowAbi, functionName, args } as never;
    try {
      await this.client.simulateContract({
        account: sender,
        address: this.escrowAddress,
        ...(request as object),
      } as never);
    } catch (error) {
      throw revertFrom(error) ?? error;
    }
    const data = encodeFunctionData(request);
    return this.submit(sender, [{ to: this.escrowAddress, value: 0n, data }]);
  }

  openDeal(
    actor: Actor,
    p: { ref: Hex32; amount: bigint; proof: Hex; transferWindowSeconds?: number },
  ) {
    if (p.transferWindowSeconds !== undefined)
      return this.write(actor.address, "openDealWithWindow", [
        p.ref,
        p.amount,
        BigInt(p.transferWindowSeconds),
        p.proof,
      ]);
    return this.write(actor.address, "openDeal", [p.ref, p.amount, p.proof]);
  }

  async fund(
    actor: Actor,
    p: { dealId: Hex32; amount: bigint; buyerEmailCommitment: Hex32; recipientHintHash: Hex32 },
  ) {
    const allowance = await this.client.readContract({
      address: this.token,
      abi: testUsdAbi,
      functionName: "allowance",
      args: [actor.address, this.escrowAddress],
    });
    if (allowance < p.amount) {
      const data = encodeFunctionData({
        abi: testUsdAbi,
        functionName: "approve",
        args: [this.escrowAddress, p.amount],
      });
      await this.submit(actor.address, [{ to: this.token, value: 0n, data }]);
    }
    return this.write(actor.address, "fund", [
      p.dealId,
      p.buyerEmailCommitment,
      p.recipientHintHash,
    ]);
  }

  markTransferred(actor: Actor, dealId: Hex32) {
    return this.write(actor.address, "markTransferred", [dealId]);
  }

  confirmReceived(actor: Actor, dealId: Hex32) {
    return this.write(actor.address, "confirmReceived", [dealId]);
  }

  claimWithProof(actor: Actor, p: { dealId: Hex32; proof: Hex }) {
    return this.write(actor.address, "claimWithProof", [p.dealId, p.proof]);
  }

  disputeWithProof(actor: Actor, p: { dealId: Hex32; proof: Hex }) {
    return this.write(actor.address, "disputeWithProof", [p.dealId, p.proof]);
  }

  cancelListing(actor: Actor, dealId: Hex32) {
    return this.write(actor.address, "cancelListing", [dealId]);
  }

  refundBuyer(actor: Actor, dealId: Hex32) {
    return this.write(actor.address, "refundBuyer", [dealId]);
  }

  async finalizeClaim(dealId: Hex32) {
    return this.write(await this.relayerAddress(), "finalizeClaim", [dealId]);
  }

  async refundExpired(dealId: Hex32) {
    return this.write(await this.relayerAddress(), "refundExpired", [dealId]);
  }

  withdraw(actor: Actor) {
    return this.write(actor.address, "withdraw", []);
  }

  async getDeal(dealId: Hex32): Promise<OnchainDeal | null> {
    const raw = await this.client.readContract({
      address: this.escrowAddress,
      abi: passVouchEscrowAbi,
      functionName: "getDeal",
      args: [dealId],
    });
    const deal = toOnchainDeal(raw);
    return deal.state === 0 ? null : deal;
  }

  async getLogs(fromBlock: bigint, toBlock: bigint | "latest") {
    const upper = toBlock === "latest" ? await this.client.getBlockNumber() : toBlock;
    if (upper < fromBlock) return { logs: [] as EscrowLog[], toBlock: upper };
    const raw = await this.client.getLogs({
      address: this.escrowAddress,
      fromBlock,
      toBlock: upper,
    });
    const blocks = new Map<bigint, number>();
    for (const number of new Set(raw.map((log) => log.blockNumber)))
      if (number !== null)
        blocks.set(number, Number((await this.client.getBlock({ blockNumber: number })).timestamp));
    return { logs: decodeEscrowLogs(raw, blocks), toBlock: upper };
  }

  async headBlock(): Promise<bigint> {
    return this.client.getBlockNumber();
  }

  async now(): Promise<number> {
    const block = await this.client.getBlock();
    return Number(block.timestamp);
  }
}
