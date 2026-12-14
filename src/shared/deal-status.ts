/** Derived deal status, fee math, and timer profiles. */

export const FEE_BPS = 100;
export const BPS = 10_000;
export const COMPARISON_FEE_BPS = 3000;
export const CENT_UNITS = 10_000;
export const MIN_PRICE_CENTS = 100;
export const MAX_PRICE_CENTS = 1_000_000;
export const RESERVATION_SECONDS = 120;
export const VERIFICATION_TTL_SECONDS = 24 * 60 * 60;
export const EVENT_GRACE_DAYS = 2;
export const SECONDS_PER_DAY = 86_400;

export const DEFAULT_PRIVATE_TRANSFER_WINDOW_SECONDS = 7200;
export const DEFAULT_PUBLIC_TRANSFER_WINDOW_SECONDS = 43_200;
export const MIN_TRANSFER_WINDOW_SECONDS = 7200;
export const MIN_DEMO_TRANSFER_WINDOW_SECONDS = 60;
export const MAX_TRANSFER_WINDOW_SECONDS = 86_400;
export const DEMO_TRANSFER_WINDOW_SECONDS = 120;
export const TRANSFER_WINDOW_PRESETS = [7200, 21_600, 43_200, 86_400] as const;

export function defaultTransferWindowSeconds(isPublic: boolean): number {
  return isPublic
    ? DEFAULT_PUBLIC_TRANSFER_WINDOW_SECONDS
    : DEFAULT_PRIVATE_TRANSFER_WINDOW_SECONDS;
}

export type TimerProfileName = "standard" | "demo";

export interface TimerProfile {
  transferWindow: number;
  inspectWindow: number;
  challengeWindow: number;
  settlementGrace: number;
  maxClockSkew: number;
}

export const TIMER_PROFILES: Record<TimerProfileName, TimerProfile> = {
  standard: {
    transferWindow: 7200,
    inspectWindow: 14_400,
    challengeWindow: 900,
    settlementGrace: 1800,
    maxClockSkew: 300,
  },
  demo: {
    transferWindow: 120,
    inspectWindow: 180,
    challengeWindow: 60,
    settlementGrace: 30,
    maxClockSkew: 300,
  },
};

export const DEAL_STATUSES = [
  "pending_open",
  "open",
  "reserved",
  "funded",
  "transferred",
  "refundable",
  "claim_pending",
  "claim_finalizable",
  "released",
  "refunded",
  "cancelled",
] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];

export const RESOLVED_TYPES = ["released", "refunded", "cancelled"] as const;
export type ResolvedType = (typeof RESOLVED_TYPES)[number];

export const RESOLVED_REASONS = [
  "buyer_confirmed",
  "claim_finalized",
  "seat_mismatch_proven",
  "transfer_window_expired",
  "inspect_window_expired",
  "seller_cancelled",
  "seller_refunded",
] as const;
export type ResolvedReason = (typeof RESOLVED_REASONS)[number];

/** On-chain `ResolutionReason` uint8 (index 0 is "none") to the DB string and terminal type. */
export const REASON_BY_CODE: Record<number, { reason: ResolvedReason; type: ResolvedType }> = {
  1: { reason: "buyer_confirmed", type: "released" },
  2: { reason: "claim_finalized", type: "released" },
  3: { reason: "seat_mismatch_proven", type: "refunded" },
  4: { reason: "transfer_window_expired", type: "refunded" },
  5: { reason: "inspect_window_expired", type: "refunded" },
  6: { reason: "seller_cancelled", type: "cancelled" },
  7: { reason: "seller_refunded", type: "refunded" },
};

/** Reasons that burn the listing nullifier (the seat can never be listed again). */
export const BURNING_REASONS: readonly ResolvedReason[] = [
  "buyer_confirmed",
  "claim_finalized",
  "seat_mismatch_proven",
];

type Moment = Date | number | null | undefined;

export interface DealStatusInput {
  openedAt: Moment;
  buyerReservedUntil: Moment;
  fundedAt: Moment;
  refundableAt: Moment;
  transferMarkedAt: Moment;
  claimInitiatedAt: Moment;
  claimWindowEndsAt: Moment;
  resolvedType: ResolvedType | null | undefined;
}

export function toMs(moment: Moment): number | null {
  if (moment === null || moment === undefined) return null;
  return typeof moment === "number" ? moment : moment.getTime();
}

export function deriveDealStatus(deal: DealStatusInput, nowMs: number): DealStatus {
  if (deal.resolvedType) return deal.resolvedType;
  if (toMs(deal.claimInitiatedAt) !== null)
    return nowMs >= (toMs(deal.claimWindowEndsAt) ?? Infinity)
      ? "claim_finalizable"
      : "claim_pending";
  if (toMs(deal.fundedAt) !== null) {
    if (nowMs >= (toMs(deal.refundableAt) ?? Infinity)) return "refundable";
    return toMs(deal.transferMarkedAt) === null ? "funded" : "transferred";
  }
  if (toMs(deal.openedAt) !== null) {
    const reservedUntil = toMs(deal.buyerReservedUntil);
    return reservedUntil !== null && nowMs < reservedUntil ? "reserved" : "open";
  }
  return "pending_open";
}

/**
 * `(transferMarkedAt == 0 ? transferWindowEndsAt : inspectWindowEndsAt) + settlementGrace`, in
 * seconds.
 */
export function refundableAtSeconds(
  deal: { transferWindowEndsAt: number; transferMarkedAt: number; inspectWindowEndsAt: number },
  settlementGrace: number,
): number {
  const base = deal.transferMarkedAt === 0 ? deal.transferWindowEndsAt : deal.inspectWindowEndsAt;
  return base + settlementGrace;
}

export function computeFeeCents(priceCents: number): number {
  return Math.floor((priceCents * FEE_BPS) / BPS);
}

export function computeSellerPayoutCents(priceCents: number): number {
  return priceCents - computeFeeCents(priceCents);
}

export function computeComparisonFeeCents(priceCents: number): number {
  return Math.floor((priceCents * COMPARISON_FEE_BPS) / BPS);
}

export function computeSavingsCents(priceCents: number): number {
  return computeComparisonFeeCents(priceCents) - computeFeeCents(priceCents);
}

export interface PriceBreakdown {
  priceCents: number;
  feeCents: number;
  sellerPayoutCents: number;
  comparisonFeeCents: number;
  savingsCents: number;
}

export function priceBreakdown(priceCents: number): PriceBreakdown {
  return {
    priceCents,
    feeCents: computeFeeCents(priceCents),
    sellerPayoutCents: computeSellerPayoutCents(priceCents),
    comparisonFeeCents: computeComparisonFeeCents(priceCents),
    savingsCents: computeSavingsCents(priceCents),
  };
}

export function centsToUnits(cents: number): bigint {
  return BigInt(cents) * BigInt(CENT_UNITS);
}

/** Whole cents from token units (floors; on-chain amounts are always whole-cent multiples). */
export function unitsToCents(units: bigint): number {
  return Number(units / BigInt(CENT_UNITS));
}

/** `$1,234.50` from integer cents. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const dollars = Math.floor(absolute / 100)
    .toString()
    .replaceAll(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}$${dollars}.${String(absolute % 100).padStart(2, "0")}`;
}

/** Events stay listable until the end of the UTC day after the event day (`(eventDay + 2) * 86400`). */
export function eventExpiresAtSeconds(eventDay: number): number {
  return (eventDay + EVENT_GRACE_DAYS) * SECONDS_PER_DAY;
}

export function isEventPast(eventDay: number, nowSeconds: number): boolean {
  return nowSeconds >= eventExpiresAtSeconds(eventDay);
}
