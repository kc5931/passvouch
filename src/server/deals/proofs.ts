import { eq } from "drizzle-orm";

import { schema } from "../../db";
import type { DealRow } from "../../db/schema";
import type { EmailKindName } from "../../lib/zkemail/types";
import { deriveDealStatus } from "../../shared/deal-status";
import { ERROR_TABLE } from "../../shared/schemas";
import type { ApiErrorCode, DealViewT } from "../../shared/schemas";
import { AppError, isAppError } from "../app-error";
import { PROOF_KIND } from "../chain/adapter";
import { ingestEmail, rowToVerified } from "../email/pipeline";
import type { EmailInputT } from "../email/pipeline";
import { chainNowMs } from "../services";
import type { Services } from "../services";
import { actorFor, loadDeal, onchainId, submitChainCall, viewOf, wrongState } from "./common";
import { appendDealEvent } from "./events";
import { publishApplied } from "./notify";
import { claimAvailableFor, roleOf } from "./view";

export type ProofRole = "claim" | "dispute";
export type ProofResult =
  | { status: "accepted"; deal: DealViewT }
  | { status: "processing"; proofId: string };

const PROOF_SETUP = {
  claim: { kind: "seller_transfer_accepted", proofKind: PROOF_KIND.SellerTransferAccepted },
  dispute: { kind: "buyer_transfer_accepted", proofKind: PROOF_KIND.BuyerTransferAccepted },
} as const satisfies Record<ProofRole, { kind: EmailKindName; proofKind: number }>;

function authorize(deal: DealRow, userId: string, role: ProofRole): void {
  if (role === "claim") {
    if (deal.sellerUserId !== userId) throw new AppError("FORBIDDEN");
    if (!claimAvailableFor(deal.provider)) throw new AppError("CLAIM_UNAVAILABLE");
    return;
  }
  if (roleOf(deal, { userId }) !== "buyer") throw new AppError("FORBIDDEN");
}

function alreadyDone(deal: DealRow, role: ProofRole): boolean {
  if (role === "claim") return deal.claimInitiatedAt !== null;
  return deal.resolvedReason === "seat_mismatch_proven";
}

function isRejectionCode(code: string): code is ApiErrorCode {
  return code in ERROR_TABLE;
}

async function recordRejection(
  services: Services,
  deal: DealRow,
  userId: string,
  role: ProofRole,
  proofId: string | null,
  error: AppError,
): Promise<void> {
  if (!isRejectionCode(error.code)) return;
  const nowMs = await chainNowMs(services);
  const at = new Date(nowMs);
  if (proofId)
    await services.db
      .update(schema.dealProofs)
      .set({ resolvedAt: at, resolvedType: "rejected", resolvedReason: error.code })
      .where(eq(schema.dealProofs.id, proofId));
  const seq = await appendDealEvent(services.db, deal.id, {
    type: "proof_rejected",
    payload: { type: "proof_rejected", role, code: error.code },
    actor: role === "claim" ? "seller" : "buyer",
    actorUserId: userId,
    occurredAt: at,
  });
  await publishApplied(services.publisher, [{ dealId: deal.id, seq }]);
}

/**
 * Seller claim or buyer dispute. The email is verified and stored first. The adapter then runs the
 * same guards as the contract before spending a transaction, so a bad email fails with a precise
 * code, is recorded on the deal, and emits `proof_rejected`.
 */
export async function submitProof(
  services: Services,
  userId: string,
  input: { dealId: string; email: EmailInputT },
  role: ProofRole,
): Promise<ProofResult> {
  const deal = await loadDeal(services, input.dealId);
  authorize(deal, userId, role);
  if (alreadyDone(deal, role))
    return { status: "accepted", deal: await viewOf(services, deal.id, userId) };
  const nowMs = await chainNowMs(services);
  if (deal.resolvedAt) throw wrongState(deal, nowMs);
  if (deriveDealStatus(deal, nowMs) === "pending_open" || !deal.fundedAt)
    throw wrongState(deal, nowMs);

  const setup = PROOF_SETUP[role];
  let proofId: string | null = null;
  try {
    const { row, email } = await ingestEmail(services, userId, input.email, setup.kind);
    const { adapter, prover } = services.runtime;
    const [proofRow] = await services.db
      .insert(schema.dealProofs)
      .values({
        dealId: deal.id,
        emailVerificationId: row.id,
        role,
        submittedByUserId: userId,
        acceptNullifier: adapter.acceptNullifier(email.emailNullifier),
        submittedAt: new Date(nowMs),
      })
      .returning({ id: schema.dealProofs.id });
    if (!proofRow) throw new Error("proof insert returned no row");
    const pendingProofId = proofRow.id;
    proofId = pendingProofId;
    const actor = await actorFor(services, userId);
    const proved = await prover.prove({
      verified: rowToVerified(row),
      expectedKind: setup.proofKind,
      subject: actor.address,
    });
    if (proved.status === "pending") return { status: "processing", proofId: pendingProofId };
    const { tx } = await submitChainCall(
      services,
      { deal, userId, balanceOf: role === "dispute" ? [deal.sellerUserId, userId] : [] },
      () =>
        role === "claim"
          ? adapter.claimWithProof(actor, { dealId: onchainId(deal), proof: proved.proof })
          : adapter.disputeWithProof(actor, { dealId: onchainId(deal), proof: proved.proof }),
    );
    await services.db
      .update(schema.dealProofs)
      .set({ txHash: tx.txHash, resolvedAt: new Date(nowMs), resolvedType: "accepted" })
      .where(eq(schema.dealProofs.id, pendingProofId));
  } catch (error) {
    if (isAppError(error) && error.code !== "FORBIDDEN" && error.code !== "WRONG_STATE")
      await recordRejection(services, deal, userId, role, proofId, error);
    throw error;
  }
  return { status: "accepted", deal: await viewOf(services, deal.id, userId) };
}
