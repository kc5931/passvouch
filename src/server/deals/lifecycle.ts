import { and, eq, isNotNull, isNull, lt, or } from "drizzle-orm";

import { schema } from "../../db";
import type { DealRow } from "../../db/schema";
import { buyerEmailHash, normEmail, recipientHintHash } from "../../shared/canonical";
import type { ProviderName } from "../../shared/canonical";
import {
  RESERVATION_SECONDS,
  centsToUnits,
  deriveDealStatus,
  isEventPast,
} from "../../shared/deal-status";
import type { DealStatus } from "../../shared/deal-status";
import { STAGING_TRANSFER_EMAIL } from "../../shared/demo";
import type { DealViewT } from "../../shared/schemas";
import { AppError } from "../app-error";
import { chainNowMs } from "../services";
import type { Services } from "../services";
import { balanceCentsOf, ensureWalletRow, refreshBalance } from "../wallet";
import { actorFor, loadDeal, onchainId, submitChainCall, viewOf, wrongState } from "./common";
import { isoFromMs, roleOf } from "./view";

const PROVIDER_NAME: Record<DealRow["provider"], ProviderName> = {
  ticketmaster: "TICKETMASTER",
  axs: "AXS",
  demo: "DEMO",
};

const PAID_STATUSES: ReadonlySet<DealStatus> = new Set([
  "funded",
  "transferred",
  "refundable",
  "claim_pending",
  "claim_finalizable",
]);

function requireSeller(deal: DealRow, userId: string): void {
  if (deal.sellerUserId !== userId) throw new AppError("FORBIDDEN");
}

function requireBuyer(deal: DealRow, userId: string): void {
  if (roleOf(deal, { userId }) !== "buyer") throw new AppError("FORBIDDEN");
}

function requireParty(deal: DealRow, userId: string): void {
  if (roleOf(deal, { userId }) === "visitor") throw new AppError("FORBIDDEN");
}

async function releaseReservation(
  services: Services,
  dealId: string,
  userId: string,
): Promise<void> {
  await services.db
    .update(schema.deals)
    .set({
      buyerUserId: null,
      buyerReservedUntil: null,
      buyerTransferEmail: null,
      buyerEmailHash: null,
      buyerEmailCommitment: null,
      recipientHintHash: null,
    })
    .where(
      and(
        eq(schema.deals.id, dealId),
        eq(schema.deals.buyerUserId, userId),
        isNull(schema.deals.fundedAt),
      ),
    );
}

/** The §4.3 atomic reservation. Zero rows means someone else holds the pass or it is gone. */
async function reserveForBuyer(
  services: Services,
  deal: DealRow,
  userId: string,
  nowMs: number,
): Promise<void> {
  const reserved = await services.db
    .update(schema.deals)
    .set({
      buyerUserId: userId,
      buyerReservedUntil: new Date(nowMs + RESERVATION_SECONDS * 1000),
    })
    .where(
      and(
        eq(schema.deals.id, deal.id),
        isNotNull(schema.deals.openedAt),
        isNull(schema.deals.fundedAt),
        isNull(schema.deals.resolvedAt),
        isNull(schema.deals.deletedAt),
        or(
          isNull(schema.deals.buyerReservedUntil),
          lt(schema.deals.buyerReservedUntil, new Date(nowMs)),
          eq(schema.deals.buyerUserId, userId),
        ),
      ),
    )
    .returning({ id: schema.deals.id });
  if (reserved.length > 0) return;
  const current = await loadDeal(services, deal.id);
  const holdUntil = current.buyerReservedUntil?.getTime() ?? null;
  if (
    current.fundedAt ||
    current.resolvedAt ||
    !current.openedAt ||
    holdUntil === null ||
    holdUntil <= nowMs
  )
    throw new AppError("DEAL_NOT_AVAILABLE");
  throw new AppError("DEAL_RESERVED", { retryAt: isoFromMs(holdUntil) });
}

export async function fundDeal(
  services: Services,
  userId: string,
  input: { dealId: string; ticketEmail: string; ticketEmailConfirm: string },
): Promise<DealViewT> {
  const email = normEmail(input.ticketEmail);
  if (services.config.staging && email !== STAGING_TRANSFER_EMAIL)
    throw new AppError("INPUT_INVALID", {
      issues: [{ path: "ticketEmail", message: "Use the sample transfer email." }],
    });
  if (email !== normEmail(input.ticketEmailConfirm))
    throw new AppError("INPUT_INVALID", {
      issues: [{ path: "ticketEmailConfirm", message: "The two emails need to match." }],
    });
  const deal = await loadDeal(services, input.dealId);
  if (deal.sellerUserId === userId) throw new AppError("CANNOT_BUY_OWN_DEAL");
  if (deal.buyerUserId === userId && deal.fundedAt) return viewOf(services, deal.id, userId);
  const nowMs = await chainNowMs(services);
  if (isEventPast(deal.eventDay, Math.floor(nowMs / 1000))) throw new AppError("EVENT_IN_PAST");
  await reserveForBuyer(services, deal, userId, nowMs);

  const { adapter } = services.runtime;
  const emailHash = buyerEmailHash(email);
  const commitment = adapter.buyerEmailCommitment(onchainId(deal), emailHash);
  const hint = recipientHintHash(email, PROVIDER_NAME[deal.provider]);
  const updated = await services.db
    .update(schema.deals)
    .set({
      buyerTransferEmail: email,
      buyerEmailHash: emailHash,
      buyerEmailCommitment: commitment,
      recipientHintHash: hint,
    })
    .where(
      and(
        eq(schema.deals.id, deal.id),
        eq(schema.deals.buyerUserId, userId),
        isNull(schema.deals.fundedAt),
      ),
    )
    .returning({ id: schema.deals.id });
  if (updated.length === 0) throw new AppError("DEAL_NOT_AVAILABLE");

  try {
    const wallet = await refreshBalance(services, await ensureWalletRow(services, userId), true);
    if (balanceCentsOf(wallet) < deal.priceCents)
      throw new AppError("INSUFFICIENT_BALANCE", {
        balanceCents: balanceCentsOf(wallet),
        neededCents: deal.priceCents,
      });
    const actor = await actorFor(services, userId);
    await submitChainCall(
      services,
      { deal: await loadDeal(services, deal.id), userId, balanceOf: [userId, deal.sellerUserId] },
      () =>
        adapter.fund(actor, {
          dealId: onchainId(deal),
          amount: centsToUnits(deal.priceCents),
          buyerEmailCommitment: commitment,
          recipientHintHash: hint,
        }),
    );
  } catch (error) {
    // Do not clear buyer reservation on ambiguous chain timeouts; indexer reconciles via DealFunded.
    if (!(error instanceof AppError && error.code === "SERVICE_UNAVAILABLE"))
      await releaseReservation(services, deal.id, userId);
    throw error;
  }
  return viewOf(services, deal.id, userId);
}

export async function cancelDeal(
  services: Services,
  userId: string,
  dealId: string,
): Promise<DealViewT> {
  const deal = await loadDeal(services, dealId);
  requireSeller(deal, userId);
  const nowMs = await chainNowMs(services);
  const status = deriveDealStatus(deal, nowMs);
  if (status === "cancelled") return viewOf(services, dealId, userId);
  if (status === "pending_open") {
    const view = await viewOf(services, dealId, userId);
    await services.db
      .update(schema.deals)
      .set({ deletedAt: new Date(nowMs) })
      .where(eq(schema.deals.id, dealId));
    return view;
  }
  const actor = await actorFor(services, userId);
  const refunds = PAID_STATUSES.has(status);
  if (!refunds && status !== "open" && status !== "reserved") throw wrongState(deal, nowMs);
  await submitChainCall(services, { deal, userId, balanceOf: [userId, deal.buyerUserId] }, () =>
    refunds
      ? services.runtime.adapter.refundBuyer(actor, onchainId(deal))
      : services.runtime.adapter.cancelListing(actor, onchainId(deal)),
  );
  return viewOf(services, dealId, userId);
}

export async function markTransferred(
  services: Services,
  userId: string,
  dealId: string,
): Promise<DealViewT> {
  const deal = await loadDeal(services, dealId);
  requireSeller(deal, userId);
  if (deal.transferMarkedAt) return viewOf(services, dealId, userId);
  const nowMs = await chainNowMs(services);
  if (deriveDealStatus(deal, nowMs) !== "funded") throw wrongState(deal, nowMs);
  const deadline = deal.transferWindowEndsAt?.getTime() ?? null;
  if (deadline !== null && nowMs >= deadline)
    throw new AppError("DEADLINE_PASSED", { at: isoFromMs(deadline) });
  const actor = await actorFor(services, userId);
  await submitChainCall(services, { deal, userId }, () =>
    services.runtime.adapter.markTransferred(actor, onchainId(deal)),
  );
  return viewOf(services, dealId, userId);
}

export async function confirmReceived(
  services: Services,
  userId: string,
  dealId: string,
): Promise<DealViewT> {
  const deal = await loadDeal(services, dealId);
  requireBuyer(deal, userId);
  if (deal.resolvedType === "released") return viewOf(services, dealId, userId);
  const nowMs = await chainNowMs(services);
  if (!PAID_STATUSES.has(deriveDealStatus(deal, nowMs))) throw wrongState(deal, nowMs);
  const actor = await actorFor(services, userId);
  await submitChainCall(services, { deal, userId, balanceOf: [userId, deal.sellerUserId] }, () =>
    services.runtime.adapter.confirmReceived(actor, onchainId(deal)),
  );
  return viewOf(services, dealId, userId);
}

export async function finalizeClaim(
  services: Services,
  userId: string,
  dealId: string,
): Promise<DealViewT> {
  const deal = await loadDeal(services, dealId);
  requireParty(deal, userId);
  if (deal.resolvedReason === "claim_finalized") return viewOf(services, dealId, userId);
  const nowMs = await chainNowMs(services);
  const status = deriveDealStatus(deal, nowMs);
  if (status === "claim_pending")
    throw new AppError("DEADLINE_NOT_REACHED", {
      at: isoFromMs(deal.claimWindowEndsAt?.getTime() ?? nowMs),
    });
  if (status !== "claim_finalizable") throw wrongState(deal, nowMs);
  await submitChainCall(
    services,
    { deal, userId, balanceOf: [deal.sellerUserId, deal.buyerUserId] },
    () => services.runtime.adapter.finalizeClaim(onchainId(deal)),
  );
  return viewOf(services, dealId, userId);
}

export async function refundExpired(
  services: Services,
  userId: string,
  dealId: string,
): Promise<DealViewT> {
  const deal = await loadDeal(services, dealId);
  requireParty(deal, userId);
  if (deal.resolvedType === "refunded") return viewOf(services, dealId, userId);
  const nowMs = await chainNowMs(services);
  const status = deriveDealStatus(deal, nowMs);
  const refundableAt = deal.refundableAt?.getTime() ?? null;
  if ((status === "funded" || status === "transferred") && refundableAt !== null)
    throw new AppError("DEADLINE_NOT_REACHED", { at: isoFromMs(refundableAt) });
  if (status !== "refundable") throw wrongState(deal, nowMs);
  await submitChainCall(
    services,
    { deal, userId, balanceOf: [deal.sellerUserId, deal.buyerUserId] },
    () => services.runtime.adapter.refundExpired(onchainId(deal)),
  );
  return viewOf(services, dealId, userId);
}
