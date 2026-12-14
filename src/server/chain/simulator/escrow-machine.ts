import { ZERO_HASH } from "../../../shared/canonical";
import type { Hex32 } from "../../../shared/canonical";
/* oxlint-disable max-lines */
import {
  acceptNullifier as acceptNullifierOf,
  buyerEmailCommitment as buyerCommitmentOf,
  computeDealId,
  listingNullifier as listingNullifierOf,
} from "../../../shared/commitments";
import type { ChainScope } from "../../../shared/commitments";
import { CENT_UNITS, FEE_BPS, BPS, eventExpiresAtSeconds } from "../../../shared/deal-status";
import { PROOF_KIND } from "../adapter";
import type { Address, EscrowEvent, OnchainDeal, TimerConfig } from "../adapter";
import { asAddress } from "../brands";
import type { EmailClaim, VerifyOutcome } from "../claim";

/**
 * Pure escrow state machine. Mirrors `PassVouchEscrow`
 * guard order and revert names. `step` never mutates its input.
 */

export const STATE = {
  None: 0,
  Open: 1,
  Funded: 2,
  Transferred: 3,
  ClaimPending: 4,
  Released: 5,
  Refunded: 6,
  Cancelled: 7,
} as const;

const CENT = BigInt(CENT_UNITS);
export const MIN_AMOUNT = 1_000_000n;
export const MAX_AMOUNT = 10_000_000_000n;

export interface MachineState {
  deals: Record<string, OnchainDeal>;
  listingLockOf: Record<string, Hex32>;
  listingBurned: Record<string, true>;
  acceptNullifierUsed: Record<string, true>;
  fundedDealBySeat: Record<string, Hex32>;
  balances: Record<string, bigint>;
}

export interface MachineContext extends Omit<ChainScope, "escrowAddress"> {
  escrowAddress: Address;
  timers: TimerConfig;
  feeRecipient: Address;
}

export type Call =
  | {
      name: "openDeal";
      caller: Address;
      ref: Hex32;
      amount: bigint;
      verified: VerifyOutcome;
      transferWindowSeconds?: number;
    }
  | {
      name: "fund";
      caller: Address;
      dealId: Hex32;
      buyerEmailCommitment: Hex32;
      recipientHintHash: Hex32;
    }
  | { name: "markTransferred"; caller: Address; dealId: Hex32 }
  | { name: "confirmReceived"; caller: Address; dealId: Hex32 }
  | { name: "claimWithProof"; caller: Address; dealId: Hex32; verified: VerifyOutcome }
  | { name: "finalizeClaim"; caller: Address; dealId: Hex32 }
  | { name: "disputeWithProof"; caller: Address; dealId: Hex32; verified: VerifyOutcome }
  | { name: "refundExpired"; caller: Address; dealId: Hex32 }
  | { name: "cancelListing"; caller: Address; dealId: Hex32 }
  | { name: "refundBuyer"; caller: Address; dealId: Hex32 }
  | { name: "withdraw"; caller: Address };

export type StepResult =
  | { ok: true; state: MachineState; events: EscrowEvent[] }
  | { ok: false; revert: string; args: unknown[] };

export function emptyState(): MachineState {
  return {
    deals: {},
    listingLockOf: {},
    listingBurned: {},
    acceptNullifierUsed: {},
    fundedDealBySeat: {},
    balances: {},
  };
}

export function feeOf(amount: bigint): bigint {
  return ((amount * BigInt(FEE_BPS)) / BigInt(BPS) / CENT) * CENT;
}

export function refundableAt(deal: OnchainDeal, timers: TimerConfig): number {
  const base = deal.transferMarkedAt === 0 ? deal.transferWindowEndsAt : deal.inspectWindowEndsAt;
  return base + timers.settlementGrace;
}

class Revert extends Error {
  constructor(
    readonly revert: string,
    readonly args: unknown[] = [],
  ) {
    super(revert);
  }
}

function fail(revert: string, ...args: unknown[]): never {
  throw new Revert(revert, args);
}

function isZero(hash: Hex32): boolean {
  return hash === ZERO_HASH;
}

function loadDeal(state: MachineState, dealId: Hex32): OnchainDeal {
  const deal = state.deals[dealId];
  if (!deal || deal.state === STATE.None) return fail("DealNotFound", dealId);
  return deal;
}

function requireState(deal: OnchainDeal, dealId: Hex32, allowed: readonly number[]): void {
  if (!allowed.includes(deal.state)) fail("InvalidState", dealId, deal.state);
}

function transfer(state: MachineState, from: Address, to: Address, amount: bigint): void {
  if (amount === 0n) return;
  const balance = state.balances[from] ?? 0n;
  if (balance < amount) fail("ERC20InsufficientBalance", from, balance, amount);
  state.balances[from] = balance - amount;
  state.balances[to] = (state.balances[to] ?? 0n) + amount;
}

function requireVerified(verified: VerifyOutcome): EmailClaim {
  if (!verified.ok) return fail(verified.revert, ...verified.args);
  return verified.claim;
}

function requireKind(claim: EmailClaim, expected: number): void {
  if (claim.kind !== expected) fail("ProofKindMismatch", expected, claim.kind);
}

interface Run {
  state: MachineState;
  events: EscrowEvent[];
  context: MachineContext;
  now: number;
}

function resolve(
  run: Run,
  dealId: Hex32,
  deal: OnchainDeal,
  terminal: 5 | 6 | 7,
  reason: 1 | 2 | 3 | 4 | 5 | 6 | 7,
  burn: boolean,
): void {
  const { state, context, now } = run;
  deal.state = terminal;
  deal.reason = reason;
  deal.resolvedAt = now;
  if (burn) state.listingBurned[deal.listingNullifier] = true;
  if (state.listingLockOf[deal.listingNullifier] === dealId)
    delete state.listingLockOf[deal.listingNullifier];
  let sellerAmount = 0n;
  let feeAmount = 0n;
  let buyerAmount = 0n;
  if (terminal === STATE.Released) {
    feeAmount = deal.fee;
    sellerAmount = deal.amount - deal.fee;
    transfer(state, context.escrowAddress, deal.seller, sellerAmount);
    transfer(state, context.escrowAddress, context.feeRecipient, feeAmount);
  } else if (terminal === STATE.Refunded) {
    buyerAmount = deal.amount;
    transfer(state, context.escrowAddress, deal.buyer, buyerAmount);
  }
  run.events.push({
    name: "DealResolved",
    dealId,
    state: terminal,
    reason,
    sellerAmount,
    feeAmount,
    buyerAmount,
    resolvedAt: now,
  });
}

function checkEmailWindow(claim: EmailClaim, deal: OnchainDeal, run: Run): void {
  const skew = run.context.timers.maxClockSkew;
  if (claim.emailTimestamp + skew < deal.fundedAt)
    fail("EmailTooEarly", claim.emailTimestamp, deal.fundedAt);
  if (claim.emailTimestamp > run.now + skew) fail("EmailInFuture", claim.emailTimestamp);
}

function openDeal(run: Run, call: Extract<Call, { name: "openDeal" }>): void {
  const { state, context, now } = run;
  if (call.amount % CENT !== 0n) fail("AmountNotWholeCents", call.amount);
  if (call.amount < MIN_AMOUNT || call.amount > MAX_AMOUNT) fail("AmountOutOfRange", call.amount);
  const claim = requireVerified(call.verified);
  requireKind(claim, PROOF_KIND.ListingReceipt);
  if (claim.subject !== call.caller) fail("ProofSubjectMismatch");
  if (claim.seatHashes.length !== 1) fail("ListingSeatCount", claim.seatHashes.length);
  if (claim.eventDay === 0 || now >= eventExpiresAtSeconds(claim.eventDay))
    fail("EventAlreadyPassed", claim.eventDay);
  const seatHash = claim.seatHashes[0] ?? ZERO_HASH;
  const nullifier = listingNullifierOf(context, seatHash, claim.toEmailHash);
  if (state.listingBurned[nullifier]) fail("SeatAlreadySold", nullifier);
  const dealId = computeDealId(context, call.caller, call.ref);
  if ((state.deals[dealId]?.state ?? STATE.None) !== STATE.None) fail("DealAlreadyExists", dealId);
  const fee = feeOf(call.amount);
  const transferWindow = call.transferWindowSeconds ?? context.timers.transferWindow;
  if (transferWindow < 60 || transferWindow > 86_400) fail("InvalidTransferWindow", transferWindow);
  state.deals[dealId] = {
    seller: call.caller,
    buyer: asAddress("0x0000000000000000000000000000000000000000"),
    amount: call.amount,
    fee,
    provider: claim.provider,
    state: STATE.Open,
    reason: 0,
    eventDay: claim.eventDay,
    openedAt: now,
    fundedAt: 0,
    transferWindowEndsAt: 0,
    transferMarkedAt: 0,
    inspectWindowEndsAt: 0,
    claimInitiatedAt: 0,
    claimWindowEndsAt: 0,
    claimEmailAt: 0,
    resolvedAt: 0,
    ref: call.ref,
    seatHash,
    eventKeyHash: claim.eventKeyHash,
    listingNullifier: nullifier,
    sellerNameHintHash: claim.nameHintHash,
    buyerEmailCommitment: ZERO_HASH,
    recipientHintHash: ZERO_HASH,
    claimAcceptNullifier: ZERO_HASH,
    transferWindow,
  };
  run.events.push({
    name: "DealOpened",
    dealId,
    seller: call.caller,
    ref: call.ref,
    provider: claim.provider,
    amount: call.amount,
    fee,
    seatHash,
    eventKeyHash: claim.eventKeyHash,
    listingNullifier: nullifier,
    eventDay: claim.eventDay,
  });
}

function fund(run: Run, call: Extract<Call, { name: "fund" }>): void {
  const { state, context, now } = run;
  const deal = loadDeal(state, call.dealId);
  requireState(deal, call.dealId, [STATE.Open]);
  if (call.caller === deal.seller) fail("SellerCannotBuy");
  if (isZero(call.buyerEmailCommitment) || isZero(call.recipientHintHash)) fail("ZeroCommitment");
  if (now >= eventExpiresAtSeconds(deal.eventDay)) fail("EventAlreadyPassed", deal.eventDay);
  if (state.listingBurned[deal.listingNullifier]) fail("SeatAlreadySold", deal.listingNullifier);
  const lockedBy = state.listingLockOf[deal.listingNullifier];
  if (lockedBy && !isZero(lockedBy)) fail("SeatInEscrow", deal.listingNullifier, lockedBy);
  state.listingLockOf[deal.listingNullifier] = call.dealId;
  state.fundedDealBySeat[deal.seatHash] = call.dealId;
  deal.buyer = call.caller;
  deal.buyerEmailCommitment = call.buyerEmailCommitment;
  deal.recipientHintHash = call.recipientHintHash;
  deal.fundedAt = now;
  deal.transferWindowEndsAt = now + (deal.transferWindow ?? context.timers.transferWindow);
  deal.state = STATE.Funded;
  transfer(state, call.caller, context.escrowAddress, deal.amount);
  run.events.push({
    name: "DealFunded",
    dealId: call.dealId,
    buyer: call.caller,
    buyerEmailCommitment: call.buyerEmailCommitment,
    recipientHintHash: call.recipientHintHash,
    fundedAt: now,
    transferWindowEndsAt: deal.transferWindowEndsAt,
  });
}

function markTransferred(run: Run, call: Extract<Call, { name: "markTransferred" }>): void {
  const deal = loadDeal(run.state, call.dealId);
  requireState(deal, call.dealId, [STATE.Funded]);
  if (call.caller !== deal.seller) fail("NotSeller");
  if (run.now >= deal.transferWindowEndsAt) fail("TransferWindowClosed", deal.transferWindowEndsAt);
  deal.transferMarkedAt = run.now;
  deal.inspectWindowEndsAt = run.now + run.context.timers.inspectWindow;
  deal.state = STATE.Transferred;
  run.events.push({
    name: "TransferMarked",
    dealId: call.dealId,
    transferMarkedAt: deal.transferMarkedAt,
    inspectWindowEndsAt: deal.inspectWindowEndsAt,
  });
}

function confirmReceived(run: Run, call: Extract<Call, { name: "confirmReceived" }>): void {
  const deal = loadDeal(run.state, call.dealId);
  requireState(deal, call.dealId, [STATE.Funded, STATE.Transferred, STATE.ClaimPending]);
  if (call.caller !== deal.buyer) fail("NotBuyer");
  resolve(run, call.dealId, deal, STATE.Released, 1, true);
}

function claimWithProof(run: Run, call: Extract<Call, { name: "claimWithProof" }>): void {
  const { state, context, now } = run;
  const deal = loadDeal(state, call.dealId);
  requireState(deal, call.dealId, [STATE.Funded, STATE.Transferred]);
  if (call.caller !== deal.seller) fail("NotSeller");
  const deadline = refundableAt(deal, context.timers);
  if (now >= deadline) fail("DeadlinePassed", deadline);
  const claim = requireVerified(call.verified);
  requireKind(claim, PROOF_KIND.SellerTransferAccepted);
  if (claim.subject !== call.caller) fail("ProofSubjectMismatch");
  if (claim.provider !== deal.provider) fail("ProviderMismatch");
  if (claim.eventKeyHash !== deal.eventKeyHash) fail("EventMismatch");
  if (isZero(claim.recipientHintHash) || claim.recipientHintHash !== deal.recipientHintHash)
    fail("RecipientMismatch");
  if (claim.seatHashes.length > 0 && !claim.seatHashes.includes(deal.seatHash))
    fail("ClaimSeatMismatch");
  checkEmailWindow(claim, deal, run);
  const accept = acceptNullifierOf(context, claim.emailNullifier);
  if (state.acceptNullifierUsed[accept]) fail("AcceptNullifierAlreadyUsed", accept);
  state.acceptNullifierUsed[accept] = true;
  deal.claimInitiatedAt = now;
  deal.claimWindowEndsAt = now + context.timers.challengeWindow;
  deal.claimEmailAt = claim.emailTimestamp;
  deal.claimAcceptNullifier = accept;
  deal.state = STATE.ClaimPending;
  run.events.push({
    name: "ClaimInitiated",
    dealId: call.dealId,
    acceptNullifier: accept,
    emailTimestamp: claim.emailTimestamp,
    claimInitiatedAt: now,
    claimWindowEndsAt: deal.claimWindowEndsAt,
  });
}

function finalizeClaim(run: Run, call: Extract<Call, { name: "finalizeClaim" }>): void {
  const deal = loadDeal(run.state, call.dealId);
  requireState(deal, call.dealId, [STATE.ClaimPending]);
  if (run.now < deal.claimWindowEndsAt) fail("ChallengeWindowOpen", deal.claimWindowEndsAt);
  resolve(run, call.dealId, deal, STATE.Released, 2, true);
}

/**
 * T8 cross-deal check: every proven seat belongs to another live deal bought with this `To:`
 * address.
 */
function seatsBelongToOtherDeal(run: Run, dealId: Hex32, claim: EmailClaim): Hex32 | null {
  const { state, context } = run;
  let found: Hex32 | null = null;
  for (const seat of claim.seatHashes) {
    const otherId = state.fundedDealBySeat[seat];
    const other = otherId ? state.deals[otherId] : undefined;
    if (!otherId || !other || otherId === dealId || other.state === STATE.Cancelled) return null;
    if (buyerCommitmentOf(context, otherId, claim.toEmailHash) !== other.buyerEmailCommitment)
      return null;
    found ??= otherId;
  }
  return found;
}

function disputeWithProof(run: Run, call: Extract<Call, { name: "disputeWithProof" }>): void {
  const { state, context, now } = run;
  const deal = loadDeal(state, call.dealId);
  requireState(deal, call.dealId, [STATE.Funded, STATE.Transferred, STATE.ClaimPending]);
  if (call.caller !== deal.buyer) fail("NotBuyer");
  if (deal.state === STATE.ClaimPending && now >= deal.claimWindowEndsAt)
    fail("ChallengeWindowClosed", deal.claimWindowEndsAt);
  const claim = requireVerified(call.verified);
  requireKind(claim, PROOF_KIND.BuyerTransferAccepted);
  if (claim.subject !== call.caller) fail("ProofSubjectMismatch");
  if (claim.provider !== deal.provider) fail("ProviderMismatch");
  if (claim.eventKeyHash !== deal.eventKeyHash) fail("EventMismatch");
  if (buyerCommitmentOf(context, call.dealId, claim.toEmailHash) !== deal.buyerEmailCommitment)
    fail("NotDealRecipient");
  if (claim.seatHashes.length < 1) fail("NoSeatsProven");
  if (claim.seatHashes.includes(deal.seatHash)) fail("SeatMatches");
  checkEmailWindow(claim, deal, run);
  if (!isZero(deal.sellerNameHintHash) && claim.nameHintHash !== deal.sellerNameHintHash)
    fail("SenderMismatch");
  const other = seatsBelongToOtherDeal(run, call.dealId, claim);
  if (other) fail("SeatBelongsToOtherDeal", other);
  const accept = acceptNullifierOf(context, claim.emailNullifier);
  if (state.acceptNullifierUsed[accept]) fail("AcceptNullifierAlreadyUsed", accept);
  state.acceptNullifierUsed[accept] = true;
  deal.claimAcceptNullifier = accept;
  run.events.push({
    name: "DisputeProven",
    dealId: call.dealId,
    acceptNullifier: accept,
    provedSeatHashes: [...claim.seatHashes],
  });
  resolve(run, call.dealId, deal, STATE.Refunded, 3, true);
}

function refundExpired(run: Run, call: Extract<Call, { name: "refundExpired" }>): void {
  const deal = loadDeal(run.state, call.dealId);
  requireState(deal, call.dealId, [STATE.Funded, STATE.Transferred]);
  const deadline = refundableAt(deal, run.context.timers);
  if (run.now < deadline) fail("DeadlineNotReached", deadline);
  resolve(run, call.dealId, deal, STATE.Refunded, deal.transferMarkedAt === 0 ? 4 : 5, false);
}

function cancelListing(run: Run, call: Extract<Call, { name: "cancelListing" }>): void {
  const deal = loadDeal(run.state, call.dealId);
  requireState(deal, call.dealId, [STATE.Open]);
  if (call.caller !== deal.seller) fail("NotSeller");
  resolve(run, call.dealId, deal, STATE.Cancelled, 6, false);
}

function refundBuyer(run: Run, call: Extract<Call, { name: "refundBuyer" }>): void {
  const deal = loadDeal(run.state, call.dealId);
  requireState(deal, call.dealId, [STATE.Funded, STATE.Transferred, STATE.ClaimPending]);
  if (call.caller !== deal.seller) fail("NotSeller");
  resolve(run, call.dealId, deal, STATE.Refunded, 7, false);
}

function apply(run: Run, call: Call): void {
  switch (call.name) {
    case "openDeal":
      return openDeal(run, call);
    case "fund":
      return fund(run, call);
    case "markTransferred":
      return markTransferred(run, call);
    case "confirmReceived":
      return confirmReceived(run, call);
    case "claimWithProof":
      return claimWithProof(run, call);
    case "finalizeClaim":
      return finalizeClaim(run, call);
    case "disputeWithProof":
      return disputeWithProof(run, call);
    case "refundExpired":
      return refundExpired(run, call);
    case "cancelListing":
      return cancelListing(run, call);
    case "refundBuyer":
      return refundBuyer(run, call);
    case "withdraw":
      return fail("NothingToWithdraw");
  }
}

/** Runs one transaction. A revert leaves the input state untouched. */
export function step(
  state: MachineState,
  call: Call,
  context: MachineContext,
  nowSeconds: number,
): StepResult {
  const draft = structuredClone(state);
  const run: Run = { state: draft, events: [], context, now: nowSeconds };
  try {
    apply(run, call);
  } catch (error) {
    if (error instanceof Revert) return { ok: false, revert: error.revert, args: error.args };
    throw error;
  }
  return { ok: true, state: draft, events: run.events };
}

export function mint(state: MachineState, to: Address, units: bigint): MachineState {
  const next = structuredClone(state);
  next.balances[to] = (next.balances[to] ?? 0n) + units;
  return next;
}
