// logs apply strictly in order so `seq` stays gap-free
/* oxlint-disable max-lines, max-lines-per-function, eslint/no-await-in-loop */
import { and, eq, gt, max, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import type { Db } from "../../db";
import { isUniqueViolation, runBatch, schema } from "../../db";
import type { DealRow } from "../../db/schema";
import type { ResolvedReason } from "../../shared/deal-status";
import { REASON_BY_CODE, refundableAtSeconds, unitsToCents } from "../../shared/deal-status";
import type { DealEventPayload, DealEventType, EventActorT } from "../../shared/schemas";
import type { EscrowLog, TimerConfig } from "../chain/adapter";
import { isoFromMs } from "./view";

export interface ApplyContext {
  timers: TimerConfig;
  /** Overrides the natural actor of every event in the batch (the keeper passes `keeper`). */
  actor?: EventActorT;
  actorUserId?: string | null;
}

export interface AppliedEvent {
  dealId: string;
  seq: number;
  type: DealEventType;
}

interface PlannedEvent {
  type: DealEventType;
  payload: DealEventPayload;
  actor: EventActorT;
}

interface Plan {
  patch: Partial<typeof schema.deals.$inferInsert>;
  events: PlannedEvent[];
}

const seconds = (value: number) => new Date(value * 1000);
const secondsIso = (value: number) => isoFromMs(value * 1000);

const nextSeq = (dealId: string) =>
  sql<number>`(SELECT COALESCE(MAX(${schema.dealEvents.seq}), 0) + 1 FROM ${schema.dealEvents} WHERE ${schema.dealEvents.dealId} = ${dealId})`;

async function resolveBuyerFromLog(
  db: Db,
  deal: DealRow,
  log: Extract<EscrowLog, { name: "DealFunded" }>,
): Promise<{ buyerUserId: string | null; verified: boolean }> {
  const [wallet] = await db
    .select({ userId: schema.wallets.userId })
    .from(schema.wallets)
    .where(
      and(
        eq(schema.wallets.chainId, deal.chainId),
        eq(schema.wallets.address, log.buyer.toLowerCase()),
      ),
    );
  const buyerUserId = wallet?.userId ?? deal.buyerUserId;
  const verified =
    wallet !== undefined &&
    deal.buyerUserId === wallet.userId &&
    deal.buyerEmailCommitment === log.buyerEmailCommitment &&
    deal.recipientHintHash === log.recipientHintHash;
  return { buyerUserId, verified };
}

type RefundReason = Extract<DealEventPayload, { type: "refunded" }>["reason"];

function isRefundReason(reason: ResolvedReason): reason is RefundReason {
  return (
    reason === "seat_mismatch_proven" ||
    reason === "transfer_window_expired" ||
    reason === "inspect_window_expired" ||
    reason === "seller_refunded"
  );
}

function resolvedPlan(log: Extract<EscrowLog, { name: "DealResolved" }>): Plan {
  const mapped = REASON_BY_CODE[log.reason];
  if (!mapped) throw new Error(`unknown resolution reason ${log.reason}`);
  const patch = {
    resolvedAt: seconds(log.resolvedAt),
    resolvedType: mapped.type,
    resolvedReason: mapped.reason,
    buyerReservedUntil: null,
  };
  if (mapped.type === "cancelled")
    return {
      patch,
      events: [
        {
          type: "cancelled",
          payload: { type: "cancelled", reason: "seller_cancelled" },
          actor: "seller",
        },
      ],
    };
  if (mapped.reason === "buyer_confirmed" || mapped.reason === "claim_finalized")
    return {
      patch,
      events: [
        {
          type: "released",
          payload: {
            type: "released",
            reason: mapped.reason,
            sellerPayoutCents: unitsToCents(log.sellerAmount),
            feeCents: unitsToCents(log.feeAmount),
          },
          actor: mapped.reason === "buyer_confirmed" ? "buyer" : "keeper",
        },
      ],
    };
  if (!isRefundReason(mapped.reason)) throw new Error(`unexpected refund reason ${mapped.reason}`);
  return {
    patch,
    events: [
      {
        type: "refunded",
        payload: {
          type: "refunded",
          reason: mapped.reason,
          refundCents: unitsToCents(log.buyerAmount),
        },
        actor: mapped.reason === "seat_mismatch_proven" ? "buyer" : "keeper",
      },
    ],
  };
}

async function planFor(db: Db, log: EscrowLog, deal: DealRow, timers: TimerConfig): Promise<Plan> {
  switch (log.name) {
    case "DealOpened":
      return {
        patch: { openedAt: seconds(log.blockTimestamp) },
        events: [{ type: "opened", payload: { type: "opened" }, actor: "seller" }],
      };
    case "DealFunded": {
      const { buyerUserId, verified } = await resolveBuyerFromLog(db, deal, log);
      const refundableAt = log.transferWindowEndsAt + timers.settlementGrace;
      return {
        patch: {
          buyerUserId,
          fundedAt: seconds(log.fundedAt),
          transferWindowEndsAt: seconds(log.transferWindowEndsAt),
          refundableAt: seconds(refundableAt),
          buyerReservedUntil: null,
          buyerVerifiedAt: verified ? seconds(log.fundedAt) : null,
        },
        events: [
          {
            type: "funded",
            payload: { type: "funded", transferBy: secondsIso(log.transferWindowEndsAt) },
            actor: "buyer",
          },
          verified
            ? { type: "buyer_verified", payload: { type: "buyer_verified" }, actor: "system" }
            : { type: "buyer_mismatch", payload: { type: "buyer_mismatch" }, actor: "system" },
        ],
      };
    }
    case "TransferMarked": {
      const refundableAt = refundableAtSeconds(
        {
          transferWindowEndsAt: 0,
          transferMarkedAt: log.transferMarkedAt,
          inspectWindowEndsAt: log.inspectWindowEndsAt,
        },
        timers.settlementGrace,
      );
      return {
        patch: {
          transferMarkedAt: seconds(log.transferMarkedAt),
          inspectWindowEndsAt: seconds(log.inspectWindowEndsAt),
          refundableAt: seconds(refundableAt),
        },
        events: [
          {
            type: "transfer_marked",
            payload: {
              type: "transfer_marked",
              inspectBy: secondsIso(log.inspectWindowEndsAt),
              refundableAt: secondsIso(refundableAt),
            },
            actor: "seller",
          },
        ],
      };
    }
    case "ClaimInitiated":
      return {
        patch: {
          claimInitiatedAt: seconds(log.claimInitiatedAt),
          claimWindowEndsAt: seconds(log.claimWindowEndsAt),
          claimEmailAt: seconds(log.emailTimestamp),
        },
        events: [
          {
            type: "claim_started",
            payload: {
              type: "claim_started",
              claimWindowEndsAt: secondsIso(log.claimWindowEndsAt),
            },
            actor: "seller",
          },
        ],
      };
    case "DisputeProven":
      return {
        patch: {},
        events: [{ type: "dispute_proven", payload: { type: "dispute_proven" }, actor: "buyer" }],
      };
    case "DealResolved":
      return resolvedPlan(log);
    case "PayoutDeferred": {
      const [buyerWallet] = deal.buyerUserId
        ? await db
            .select({ address: schema.wallets.address })
            .from(schema.wallets)
            .where(eq(schema.wallets.userId, deal.buyerUserId))
        : [];
      const party =
        buyerWallet?.address.toLowerCase() === log.recipient.toLowerCase() ? "buyer" : "seller";
      return {
        patch: {},
        events: [
          { type: "payout_delayed", payload: { type: "payout_delayed", party }, actor: "system" },
        ],
      };
    }
    default: {
      const unhandled: never = log;
      throw new Error(`unhandled escrow log ${JSON.stringify(unhandled)}`);
    }
  }
}

async function alreadyApplied(db: Db, log: EscrowLog): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.dealEvents.id })
    .from(schema.dealEvents)
    .where(
      and(eq(schema.dealEvents.txHash, log.txHash), eq(schema.dealEvents.logIndex, log.logIndex)),
    );
  return row !== undefined;
}

async function latestSeq(db: Db, dealId: string): Promise<number> {
  const [row] = await db
    .select({ value: max(schema.dealEvents.seq) })
    .from(schema.dealEvents)
    .where(eq(schema.dealEvents.dealId, dealId));
  return row?.value ?? 0;
}

/** Appends an event outside the chain projection (listing, rejected proofs). Returns its `seq`. */
export async function appendDealEvent(
  db: Db,
  dealId: string,
  event: PlannedEvent & { occurredAt: Date; actorUserId?: string | null },
): Promise<number> {
  await db.insert(schema.dealEvents).values({
    dealId,
    seq: nextSeq(dealId),
    type: event.type,
    actor: event.actor,
    actorUserId: event.actorUserId ?? null,
    payload: event.payload,
    occurredAt: event.occurredAt,
  });
  return latestSeq(db, dealId);
}

async function applyLog(db: Db, log: EscrowLog, ctx: ApplyContext): Promise<AppliedEvent[]> {
  const [deal] = await db
    .select()
    .from(schema.deals)
    .where(eq(schema.deals.onchainDealId, log.dealId));
  if (!deal || (await alreadyApplied(db, log))) return [];
  const plan = await planFor(db, log, deal, ctx.timers);
  const before = await latestSeq(db, deal.id);
  const occurredAt = seconds(log.blockTimestamp);
  const items: BatchItem<"sqlite">[] = [];
  if (Object.keys(plan.patch).length > 0)
    items.push(db.update(schema.deals).set(plan.patch).where(eq(schema.deals.id, deal.id)));
  plan.events.forEach((event, index) => {
    const actor = ctx.actor ?? event.actor;
    items.push(
      db.insert(schema.dealEvents).values({
        dealId: deal.id,
        seq: nextSeq(deal.id),
        type: event.type,
        actor,
        actorUserId:
          ctx.actor === undefined || ctx.actor === event.actor ? (ctx.actorUserId ?? null) : null,
        payload: event.payload,
        txHash: index === 0 ? log.txHash : null,
        logIndex: index === 0 ? log.logIndex : null,
        occurredAt,
      }),
    );
  });
  try {
    await runBatch(db, items);
  } catch (error) {
    if (isUniqueViolation(error)) return [];
    throw error;
  }
  const rows = await db
    .select({ seq: schema.dealEvents.seq, type: schema.dealEvents.type })
    .from(schema.dealEvents)
    .where(and(eq(schema.dealEvents.dealId, deal.id), gt(schema.dealEvents.seq, before)))
    .orderBy(schema.dealEvents.seq);
  return rows.map((row) => ({ dealId: deal.id, seq: row.seq, type: row.type }));
}

/**
 * The only writer of chain-derived columns. Idempotent on `(txHash, logIndex)`; DB timestamps come
 * from event fields (chain seconds times 1000). Returns the events newly appended, for publishing.
 */
export async function applyEscrowEvents(
  db: Db,
  logs: readonly EscrowLog[],
  ctx: ApplyContext,
): Promise<AppliedEvent[]> {
  const applied: AppliedEvent[] = [];
  for (const log of logs) applied.push(...(await applyLog(db, log, ctx)));
  return applied;
}
