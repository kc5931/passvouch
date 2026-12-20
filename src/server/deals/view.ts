import { and, count, desc, eq, isNotNull, isNull, max, sql } from "drizzle-orm";
import { Temporal } from "temporal-polyfill";

import type { Db } from "../../db";
import { schema } from "../../db";
import type { DealRow } from "../../db/schema";
import { isHex32, MASK_POLICY } from "../../shared/canonical";
import type { ProviderName } from "../../shared/canonical";
import { deriveDealStatus, toMs } from "../../shared/deal-status";
import type { DealStatus } from "../../shared/deal-status";
import type { DealSummaryT, DealViewT } from "../../shared/schemas";
import { DealId } from "../../shared/schemas";

export interface Viewer {
  userId: string | null;
}

type Role = DealViewT["viewerRole"];
type Action = DealViewT["actions"][number];

const PROVIDER_NAME: Record<DealRow["provider"], ProviderName> = {
  ticketmaster: "TICKETMASTER",
  axs: "AXS",
  demo: "DEMO",
};

export function isoFromMs(ms: number): string;
export function isoFromMs(ms: number | null): string | null;
export function isoFromMs(ms: number | null): string | null {
  if (ms === null) return null;
  return Temporal.Instant.fromEpochMilliseconds(ms).toString({ fractionalSecondDigits: 0 });
}

function isoOf(moment: Date | null): string | null {
  return isoFromMs(toMs(moment));
}

/** Buyer role needs a paid deal, so a mere reservation never exposes participant-only fields. */
export function roleOf(deal: DealRow, viewer: Viewer): Role {
  if (viewer.userId === null) return "visitor";
  if (viewer.userId === deal.sellerUserId) return "seller";
  if (viewer.userId === deal.buyerUserId && deal.fundedAt !== null) return "buyer";
  return "visitor";
}

/** A provider policy that masks nothing cannot support claims by email (§1.7 T9). */
export function claimAvailableFor(provider: DealRow["provider"]): boolean {
  const policy = MASK_POLICY[PROVIDER_NAME[provider]];
  return policy.prefix > 0 || policy.suffix > 0;
}

const SELLER_ACTIONS: Partial<Record<DealStatus, Action[]>> = {
  pending_open: ["cancel"],
  open: ["cancel"],
  reserved: ["cancel"],
  funded: ["mark_transferred", "claim", "cancel"],
  transferred: ["claim", "cancel"],
  refundable: ["refund_expired", "cancel"],
  claim_pending: ["cancel"],
  claim_finalizable: ["finalize", "cancel"],
};

const BUYER_ACTIONS: Partial<Record<DealStatus, Action[]>> = {
  funded: ["confirm_received", "dispute"],
  transferred: ["confirm_received", "dispute"],
  refundable: ["refund_expired", "confirm_received", "dispute"],
  claim_pending: ["confirm_received", "dispute"],
  claim_finalizable: ["finalize", "confirm_received"],
};

export function actionsFor(
  status: DealStatus,
  role: Role,
  deal: DealRow,
  viewer: Viewer,
  claimAvailable: boolean,
): Action[] {
  if (role === "seller")
    return (SELLER_ACTIONS[status] ?? []).filter((action) => action !== "claim" || claimAvailable);
  if (role === "buyer") return BUYER_ACTIONS[status] ?? [];
  if (status === "open") return ["fund"];
  if (status === "reserved" && viewer.userId !== null && viewer.userId === deal.buyerUserId)
    return ["fund"];
  return [];
}

async function latestEventInfo(db: Db, dealId: string, includeReceipt: boolean) {
  const events = schema.dealEvents;
  const latestReceipt = db
    .select({ hash: events.txHash })
    .from(events)
    .where(
      and(
        eq(events.dealId, dealId),
        isNotNull(events.txHash),
        isNotNull(events.logIndex),
        isNull(events.deletedAt),
      ),
    )
    .orderBy(desc(events.seq))
    .limit(1);
  const [row] = await db
    .select({
      cursor: max(events.seq),
      transactionHash: includeReceipt ? sql<string | null>`(${latestReceipt})` : sql<null>`null`,
    })
    .from(events)
    .where(eq(events.dealId, dealId));
  const hash = row?.transactionHash?.toLowerCase();
  return { cursor: row?.cursor ?? 0, transactionHash: hash && isHex32(hash) ? hash : null };
}

async function sellerFirstName(db: Db, userId: string): Promise<string> {
  const [row] = await db
    .select({ name: schema.user.name })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  return (row?.name.trim().split(/\s+/)[0] ?? "").slice(0, 64);
}

async function sellerCompletedSwaps(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(schema.deals)
    .where(
      and(
        eq(schema.deals.sellerUserId, userId),
        eq(schema.deals.resolvedType, "released"),
        isNull(schema.deals.deletedAt),
      ),
    );
  return row?.total ?? 0;
}

function transferToFor(deal: DealRow, role: Role): string | null {
  if (role === "buyer") return deal.buyerTransferEmail;
  if (role === "seller" && deal.buyerVerifiedAt !== null) return deal.buyerTransferEmail;
  return null;
}

/** The viewer-specific projection of a deal row at `nowMs` (§4.1). */
export async function buildDealView(
  db: Db,
  deal: DealRow,
  viewer: Viewer,
  nowMs: number,
): Promise<DealViewT> {
  const role = roleOf(deal, viewer);
  const status = deriveDealStatus(deal, nowMs);
  const claimAvailable = claimAvailableFor(deal.provider);
  const participant = role !== "visitor";
  const includeReceipt =
    deal.chainId === 84532 &&
    (role === "seller" || (role === "buyer" && deal.buyerVerifiedAt !== null));
  return {
    id: DealId.parse(deal.id),
    status,
    viewerRole: role,
    ticket: {
      provider: deal.provider,
      eventName: deal.eventNameDisplay,
      eventDate: deal.eventDate,
      venue: deal.venueDisplay,
      section: deal.sectionDisplay,
      row: deal.rowDisplay,
      seat: deal.seatDisplay,
    },
    sellerFirstName: await sellerFirstName(db, deal.sellerUserId),
    sellerCompletedSwaps: await sellerCompletedSwaps(db, deal.sellerUserId),
    isPublic: deal.isPublic,
    transferWindowSeconds: deal.transferWindowSeconds,
    money: {
      priceCents: deal.priceCents,
      feeCents: deal.feeCents,
      sellerPayoutCents: deal.sellerPayoutCents,
      comparisonFeeCents: deal.comparisonFeeCents,
      savingsCents: deal.savingsCents,
    },
    deadlines: {
      transferBy: participant ? isoOf(deal.transferWindowEndsAt) : null,
      inspectBy: participant ? isoOf(deal.inspectWindowEndsAt) : null,
      refundableAt: participant ? isoOf(deal.refundableAt) : null,
      claimWindowEndsAt: participant ? isoOf(deal.claimWindowEndsAt) : null,
    },
    timeline: {
      openedAt: participant ? isoOf(deal.openedAt) : null,
      fundedAt: participant ? isoOf(deal.fundedAt) : null,
      transferMarkedAt: participant ? isoOf(deal.transferMarkedAt) : null,
      claimInitiatedAt: participant ? isoOf(deal.claimInitiatedAt) : null,
      resolvedAt: participant ? isoOf(deal.resolvedAt) : null,
    },
    transferTo: transferToFor(deal, role),
    buyerDetailsMatch:
      role === "seller" && deal.fundedAt !== null ? deal.buyerVerifiedAt !== null : null,
    resolution:
      deal.resolvedType && deal.resolvedReason
        ? { type: deal.resolvedType, reason: deal.resolvedReason }
        : null,
    actions: actionsFor(status, role, deal, viewer, claimAvailable),
    claimAvailable,
    ...(await latestEventInfo(db, deal.id, includeReceipt)),
  };
}

function nextDeadlineOf(deal: DealRow, status: DealStatus): string | null {
  if (status === "funded") return isoOf(deal.transferWindowEndsAt);
  if (status === "transferred") return isoOf(deal.inspectWindowEndsAt);
  if (status === "claim_pending") return isoOf(deal.claimWindowEndsAt);
  return null;
}

export async function buildDealSummary(
  db: Db,
  deal: DealRow,
  viewer: Viewer,
  nowMs: number,
): Promise<DealSummaryT> {
  const {
    transferTo: _transferTo,
    transactionHash: _transactionHash,
    deadlines: _deadlines,
    timeline: _timeline,
    ...view
  } = await buildDealView(db, deal, viewer, nowMs);
  return { ...view, nextDeadline: nextDeadlineOf(deal, view.status) };
}
