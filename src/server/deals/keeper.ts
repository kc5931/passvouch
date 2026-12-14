// due deals settle one at a time so relayer transactions stay ordered
/* oxlint-disable eslint/no-await-in-loop */
import { and, asc, eq, isNotNull, isNull, lte, or } from "drizzle-orm";

import { schema } from "../../db";
import type { DealRow } from "../../db/schema";
import { DEAL_STATE_NAMES, EscrowRevertError, refundableAtOf } from "../chain/adapter";
import type { TxOutcome } from "../chain/adapter";
import { asHex32 } from "../chain/brands";
import type { Services } from "../services";
import { applyEscrowEvents } from "./events";
import type { AppliedEvent } from "./events";
import { publishApplied } from "./notify";

/**
 * Retry delays after a failed keeper call, in seconds. After the last one the cron sweep takes
 * over.
 */
export const KEEPER_BACKOFF_SECONDS = [30, 120, 600] as const;

const SWEEP_LIMIT = 25;
const INDEXER_BATCH_BLOCKS = 2000n;
const INDEXER_SAFE_DEPTH = 2n;

const WAITING_REVERTS = new Set(["DeadlineNotReached", "ChallengeWindowOpen"]);

export type KeeperOutcome = "settled" | "waiting" | "idle" | "retry" | "gave_up";

export interface KeeperResult {
  outcome: KeeperOutcome;
  /** When the keeper should run again, in epoch ms, or `null` when nothing is pending. */
  nextRunAtMs: number | null;
  applied: AppliedEvent[];
}

/** The next time the keeper has work for a deal, from the DB projection. */
export function nextKeeperDeadlineMs(
  deal: Pick<DealRow, "resolvedAt" | "claimInitiatedAt" | "claimWindowEndsAt" | "refundableAt">,
): number | null {
  if (deal.resolvedAt) return null;
  if (deal.claimInitiatedAt) return deal.claimWindowEndsAt?.getTime() ?? null;
  return deal.refundableAt?.getTime() ?? null;
}

async function settle(services: Services, dealId: string, tx: TxOutcome): Promise<AppliedEvent[]> {
  const timers = await services.runtime.adapter.timerConfig();
  const applied = await applyEscrowEvents(services.db, tx.logs, { timers, actor: "keeper" });
  await publishApplied(services.publisher, applied);
  return applied;
}

type Due = "finalizeClaim" | "refundExpired";

function dueAction(
  chainDeal: NonNullable<Awaited<ReturnType<Services["runtime"]["adapter"]["getDeal"]>>>,
  nowSec: number,
  settlementGrace: number,
): { due: Due | null; nextSec: number | null } {
  const state = DEAL_STATE_NAMES[chainDeal.state];
  if (state === "ClaimPending")
    return nowSec >= chainDeal.claimWindowEndsAt
      ? { due: "finalizeClaim", nextSec: null }
      : { due: null, nextSec: chainDeal.claimWindowEndsAt };
  if (state !== "Funded" && state !== "Transferred") return { due: null, nextSec: null };
  const refundableAt = refundableAtOf(chainDeal, settlementGrace);
  return nowSec >= refundableAt
    ? { due: "refundExpired", nextSec: null }
    : { due: null, nextSec: refundableAt };
}

/**
 * Re-reads the deal on the chain and, when a deadline has passed, submits `finalizeClaim` or
 * `refundExpired`. `attempt` indexes `KEEPER_BACKOFF_SECONDS` after a failed submission.
 */
export async function runKeeper(
  services: Services,
  dealId: string,
  attempt = 0,
): Promise<KeeperResult> {
  const { adapter } = services.runtime;
  const [deal] = await services.db.select().from(schema.deals).where(eq(schema.deals.id, dealId));
  if (!deal || deal.resolvedAt || !deal.onchainDealId || !deal.fundedAt)
    return { outcome: "idle", nextRunAtMs: null, applied: [] };
  const onchainDealId = asHex32(deal.onchainDealId);
  const [chainDeal, nowSec, timers] = await Promise.all([
    adapter.getDeal(onchainDealId),
    adapter.now(),
    adapter.timerConfig(),
  ]);
  if (!chainDeal) return { outcome: "idle", nextRunAtMs: null, applied: [] };
  const { due, nextSec } = dueAction(chainDeal, nowSec, timers.settlementGrace);
  if (!due)
    return {
      outcome: nextSec === null ? "idle" : "waiting",
      nextRunAtMs: nextSec === null ? null : nextSec * 1000,
      applied: [],
    };
  try {
    const tx =
      due === "finalizeClaim"
        ? await adapter.finalizeClaim(onchainDealId)
        : await adapter.refundExpired(onchainDealId);
    return { outcome: "settled", nextRunAtMs: null, applied: await settle(services, dealId, tx) };
  } catch (error) {
    if (error instanceof EscrowRevertError && WAITING_REVERTS.has(error.revert))
      return {
        outcome: "waiting",
        nextRunAtMs: (nowSec + KEEPER_BACKOFF_SECONDS[0]) * 1000,
        applied: [],
      };
    const delay = KEEPER_BACKOFF_SECONDS[attempt];
    if (delay === undefined) return { outcome: "gave_up", nextRunAtMs: null, applied: [] };
    return { outcome: "retry", nextRunAtMs: (nowSec + delay) * 1000, applied: [] };
  }
}

/** Cron backstop: runs the keeper for every deal whose deadline has passed. */
export async function sweepKeeper(services: Services): Promise<KeeperResult[]> {
  const now = new Date((await services.runtime.adapter.now()) * 1000);
  const due = await services.db
    .select({ id: schema.deals.id })
    .from(schema.deals)
    .where(
      and(
        isNull(schema.deals.resolvedAt),
        isNull(schema.deals.deletedAt),
        or(
          and(isNotNull(schema.deals.claimInitiatedAt), lte(schema.deals.claimWindowEndsAt, now)),
          and(
            isNull(schema.deals.claimInitiatedAt),
            isNotNull(schema.deals.fundedAt),
            lte(schema.deals.refundableAt, now),
          ),
        ),
      ),
    )
    .orderBy(asc(schema.deals.refundableAt), asc(schema.deals.claimWindowEndsAt))
    .limit(SWEEP_LIMIT);
  const results: KeeperResult[] = [];
  for (const { id } of due)
    results.push(await runKeeper(services, id, KEEPER_BACKOFF_SECONDS.length));
  return results;
}

/**
 * Chain adapters only: applies logs up to two blocks behind the head, so direct contract calls and
 * lost responses reach the projection. Safe to rerun because `applyEscrowEvents` is idempotent.
 */
export async function runIndexer(services: Services): Promise<{ applied: number }> {
  if (services.runtime.simulator) return { applied: 0 };
  const { adapter } = services.runtime;
  const { db } = services;
  const safe = (await adapter.headBlock()) - INDEXER_SAFE_DEPTH;
  const key = and(
    eq(schema.chainSyncCursors.chainId, adapter.chainId),
    eq(schema.chainSyncCursors.escrowAddress, adapter.escrowAddress),
  );
  const [cursor] = await db.select().from(schema.chainSyncCursors).where(key);
  if (!cursor) {
    await db
      .insert(schema.chainSyncCursors)
      .values({
        chainId: adapter.chainId,
        escrowAddress: adapter.escrowAddress,
        lastProcessedBlock: Number(safe < 0n ? 0n : safe),
      })
      .onConflictDoNothing();
    return { applied: 0 };
  }
  const from = BigInt(cursor.lastProcessedBlock) + 1n;
  if (from > safe) return { applied: 0 };
  const upper = from + INDEXER_BATCH_BLOCKS - 1n;
  const to = upper < safe ? upper : safe;
  const { logs } = await adapter.getLogs(from, to);
  const timers = await adapter.timerConfig();
  const applied = await applyEscrowEvents(db, logs, { timers, actor: "external" });
  await publishApplied(services.publisher, applied);
  await db
    .update(schema.chainSyncCursors)
    .set({ lastProcessedBlock: Number(to) })
    .where(key);
  return { applied: applied.length };
}
