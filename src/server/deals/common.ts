import { eq } from "drizzle-orm";
import { BaseError } from "viem";

import { schema } from "../../db";
import type { DealRow } from "../../db/schema";
import { deriveDealStatus } from "../../shared/deal-status";
import type { DealViewT } from "../../shared/schemas";
import { AppError, codeForRevert, isDatalessCode } from "../app-error";
import { ChainUnavailableError, EscrowRevertError } from "../chain/adapter";
import type { Actor, Hex32, TxOutcome } from "../chain/adapter";
import { asAddress, asUserId } from "../chain/brands";
import { CdpError } from "../chain/cdp";
import type { Services } from "../services";
import { chainNowMs } from "../services";
import { balanceCentsOf, ensureWalletRow, findWalletRow, refreshUserBalances } from "../wallet";
import { applyEscrowEvents } from "./events";
import type { AppliedEvent } from "./events";
import { publishApplied } from "./notify";
import { buildDealView, isoFromMs } from "./view";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

export const onchainId = (deal: DealRow): Hex32 => deal.onchainDealId;

export async function loadDeal(services: Services, dealId: string): Promise<DealRow> {
  const [deal] = await services.db.select().from(schema.deals).where(eq(schema.deals.id, dealId));
  if (!deal || deal.deletedAt) throw new AppError("NOT_FOUND");
  return deal;
}

export async function viewOf(
  services: Services,
  dealId: string,
  userId: string | null,
): Promise<DealViewT> {
  const deal = await loadDeal(services, dealId);
  return buildDealView(services.db, deal, { userId }, await chainNowMs(services));
}

export async function actorFor(services: Services, userId: string): Promise<Actor> {
  const wallet = await ensureWalletRow(services, userId);
  return { userId: asUserId(userId), address: asAddress(wallet.address) };
}

export function wrongState(deal: DealRow, nowMs: number): AppError {
  return new AppError("WRONG_STATE", { status: deriveDealStatus(deal, nowMs) });
}

type DeadlineKind = "passed" | "not_reached";

function deadlineOf(deal: DealRow, kind: DeadlineKind): Date | null {
  if (deal.claimInitiatedAt) return deal.claimWindowEndsAt;
  if (kind === "not_reached") return deal.refundableAt;
  return deal.transferMarkedAt ? deal.inspectWindowEndsAt : deal.transferWindowEndsAt;
}

async function revertToAppError(
  services: Services,
  error: EscrowRevertError,
  deal: DealRow | null,
  nowMs: number,
  userId: string | null,
): Promise<AppError> {
  const code = codeForRevert(error.revert);
  if (code === "WRONG_STATE" && deal) return wrongState(deal, nowMs);
  if (code === "WRONG_STATE") return new AppError("SERVICE_UNAVAILABLE", { retryAt: null });
  if (code === "DEADLINE_PASSED" || code === "DEADLINE_NOT_REACHED") {
    const at = deal
      ? deadlineOf(deal, code === "DEADLINE_PASSED" ? "passed" : "not_reached")
      : null;
    return new AppError(code, { at: isoFromMs(at?.getTime() ?? nowMs) });
  }
  if (code === "INSUFFICIENT_BALANCE") {
    const wallet = userId ? await findWalletRow(services, userId) : null;
    return new AppError(code, {
      balanceCents: wallet ? balanceCentsOf(wallet) : 0,
      neededCents: deal?.priceCents ?? 0,
    });
  }
  if (code === "SERVICE_UNAVAILABLE") return new AppError(code, { retryAt: null });
  if (code === "SEAT_ALREADY_LISTED") return new AppError(code, { dealId: null });
  if (isDatalessCode(code)) return new AppError(code);
  throw new Error(`error ${code} needs data the revert does not carry`);
}

/**
 * Maps a failed adapter call to a §4.2 error. Revert names become precise codes. Infrastructure
 * failures (RPC, CDP, paymaster, timeouts) become `SERVICE_UNAVAILABLE`. Anything else is a bug and
 * is rethrown unchanged.
 */
export async function toAppError(
  services: Services,
  error: unknown,
  deal: DealRow | null,
  userId: string | null,
): Promise<unknown> {
  if (error instanceof AppError) return error;
  if (error instanceof EscrowRevertError)
    return revertToAppError(services, error, deal, await chainNowMs(services), userId);
  if (
    error instanceof ChainUnavailableError ||
    error instanceof CdpError ||
    error instanceof BaseError
  )
    return new AppError("SERVICE_UNAVAILABLE", { retryAt: null });
  return error;
}

export interface SubmitOptions {
  deal: DealRow | null;
  userId: string | null;
  /** Users whose balance changed, refreshed from the chain after the call. */
  balanceOf?: readonly (string | null)[];
}

/**
 * Runs one adapter call, then projects its logs with `applyEscrowEvents` and publishes them.
 * Returns the outcome and the events newly appended.
 */
export async function submitChainCall(
  services: Services,
  options: SubmitOptions,
  call: () => Promise<TxOutcome>,
): Promise<{ tx: TxOutcome; applied: AppliedEvent[] }> {
  let tx: TxOutcome;
  try {
    tx = await call();
  } catch (error) {
    throw await toAppError(services, error, options.deal, options.userId);
  }
  const timers = await services.runtime.adapter.timerConfig();
  const applied = await applyEscrowEvents(services.db, tx.logs, {
    timers,
    actorUserId: options.userId,
  });
  await refreshUserBalances(services, options.balanceOf ?? []);
  await publishApplied(services.publisher, applied);
  return { tx, applied };
}
