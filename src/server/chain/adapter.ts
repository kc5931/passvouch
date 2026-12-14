import type { Hex, Hex32 } from "../../shared/canonical";
import type { TimerProfile } from "../../shared/deal-status";

export type { Hex, Hex32 };
export type Address = Hex & { readonly __address: true };
export type UserId = string & { readonly __userId: true };

export type TimerConfig = TimerProfile;

export type ChainKind = "base-sepolia" | "base-mainnet" | "local-simulator";
export type ChainId = 8453 | 84532 | 31337;

export const DEAL_STATE_NAMES = [
  "None",
  "Open",
  "Funded",
  "Transferred",
  "ClaimPending",
  "Released",
  "Refunded",
  "Cancelled",
] as const;
export type DealStateName = (typeof DEAL_STATE_NAMES)[number];

/** `ResolutionReason` uint8 values (index 0 is none). */
export const RESOLUTION_REASON_NAMES = [
  "None",
  "BuyerConfirmed",
  "ClaimFinalized",
  "SeatMismatchProven",
  "TransferWindowExpired",
  "InspectWindowExpired",
  "SellerCancelled",
  "SellerRefunded",
] as const;

export const PROVIDER_CODES = { ticketmaster: 1, axs: 2, demo: 3 } as const;
export const PROOF_KIND = {
  None: 0,
  ListingReceipt: 1,
  SellerTransferAccepted: 2,
  BuyerTransferAccepted: 3,
} as const;

/** §2.4 `Deal` with bigint amounts, chain-second timestamps, and the state as a number. */
export interface OnchainDeal {
  seller: Address;
  buyer: Address;
  amount: bigint;
  fee: bigint;
  provider: number;
  state: number;
  reason: number;
  eventDay: number;
  openedAt: number;
  fundedAt: number;
  transferWindowEndsAt: number;
  transferMarkedAt: number;
  inspectWindowEndsAt: number;
  claimInitiatedAt: number;
  claimWindowEndsAt: number;
  claimEmailAt: number;
  resolvedAt: number;
  ref: Hex32;
  seatHash: Hex32;
  eventKeyHash: Hex32;
  listingNullifier: Hex32;
  sellerNameHintHash: Hex32;
  buyerEmailCommitment: Hex32;
  recipientHintHash: Hex32;
  claimAcceptNullifier: Hex32;
  /**
   * Per-deal transfer window in seconds (simulator persistence); falls back to contract default
   * when absent.
   */
  transferWindow?: number;
}

export type EscrowEvent =
  | {
      name: "DealOpened";
      dealId: Hex32;
      seller: Address;
      ref: Hex32;
      provider: number;
      amount: bigint;
      fee: bigint;
      seatHash: Hex32;
      eventKeyHash: Hex32;
      listingNullifier: Hex32;
      eventDay: number;
    }
  | {
      name: "DealFunded";
      dealId: Hex32;
      buyer: Address;
      buyerEmailCommitment: Hex32;
      recipientHintHash: Hex32;
      fundedAt: number;
      transferWindowEndsAt: number;
    }
  | { name: "TransferMarked"; dealId: Hex32; transferMarkedAt: number; inspectWindowEndsAt: number }
  | {
      name: "ClaimInitiated";
      dealId: Hex32;
      acceptNullifier: Hex32;
      emailTimestamp: number;
      claimInitiatedAt: number;
      claimWindowEndsAt: number;
    }
  | { name: "DisputeProven"; dealId: Hex32; acceptNullifier: Hex32; provedSeatHashes: Hex32[] }
  | {
      name: "DealResolved";
      dealId: Hex32;
      state: 5 | 6 | 7;
      reason: 1 | 2 | 3 | 4 | 5 | 6 | 7;
      sellerAmount: bigint;
      feeAmount: bigint;
      buyerAmount: bigint;
      resolvedAt: number;
    }
  | { name: "PayoutDeferred"; dealId: Hex32; recipient: Address; amount: bigint };

export type EscrowLog = EscrowEvent & {
  txHash: Hex32;
  logIndex: number;
  blockNumber: bigint;
  blockTimestamp: number;
};

export type TxOutcome = { txHash: Hex32; blockNumber: bigint; logs: EscrowLog[] };

export class EscrowRevertError extends Error {
  constructor(
    readonly revert: string,
    readonly args: readonly unknown[] = [],
  ) {
    super(revert);
    this.name = "EscrowRevertError";
  }
}

export class ChainUnavailableError extends Error {
  constructor(message = "chain unavailable") {
    super(message);
    this.name = "ChainUnavailableError";
  }
}

export type Actor = { userId: UserId; address: Address };

export interface WalletProvider {
  ensureWallet(userId: UserId): Promise<{
    address: Address;
    kind: "cdp_smart_account" | "simulated";
    providerAccountRef: string | null;
  }>;
  getTokenBalance(address: Address): Promise<bigint>;
  /** Throws on mainnet. */
  mintTestFunds(to: Address, units: bigint): Promise<TxOutcome>;
}

export interface EscrowAdapter {
  readonly kind: ChainKind;
  readonly chainId: ChainId;
  readonly escrowAddress: Address;
  readonly wallets: WalletProvider;

  timerConfig(): Promise<TimerConfig>;
  computeDealId(seller: Address, ref: Hex32): Hex32;
  buyerEmailCommitment(dealId: Hex32, buyerEmailHash: Hex32): Hex32;
  listingNullifier(seatHash: Hex32, ownerEmailHash: Hex32): Hex32;
  acceptNullifier(emailNullifier: Hex32): Hex32;

  openDeal(
    actor: Actor,
    p: { ref: Hex32; amount: bigint; proof: Hex; transferWindowSeconds?: number },
  ): Promise<TxOutcome>;
  fund(
    actor: Actor,
    p: { dealId: Hex32; amount: bigint; buyerEmailCommitment: Hex32; recipientHintHash: Hex32 },
  ): Promise<TxOutcome>;
  markTransferred(actor: Actor, dealId: Hex32): Promise<TxOutcome>;
  confirmReceived(actor: Actor, dealId: Hex32): Promise<TxOutcome>;
  claimWithProof(actor: Actor, p: { dealId: Hex32; proof: Hex }): Promise<TxOutcome>;
  disputeWithProof(actor: Actor, p: { dealId: Hex32; proof: Hex }): Promise<TxOutcome>;
  cancelListing(actor: Actor, dealId: Hex32): Promise<TxOutcome>;
  refundBuyer(actor: Actor, dealId: Hex32): Promise<TxOutcome>;
  finalizeClaim(dealId: Hex32): Promise<TxOutcome>;
  refundExpired(dealId: Hex32): Promise<TxOutcome>;
  withdraw(actor: Actor): Promise<TxOutcome>;

  getDeal(dealId: Hex32): Promise<OnchainDeal | null>;
  getLogs(
    fromBlock: bigint,
    toBlock: bigint | "latest",
  ): Promise<{ logs: EscrowLog[]; toBlock: bigint }>;
  /** Latest block number. */
  headBlock(): Promise<bigint>;
  /** Latest block timestamp in seconds. */
  now(): Promise<number>;
}

export function refundableAtOf(deal: OnchainDeal, settlementGrace: number): number {
  const base = deal.transferMarkedAt === 0 ? deal.transferWindowEndsAt : deal.inspectWindowEndsAt;
  return base + settlementGrace;
}
