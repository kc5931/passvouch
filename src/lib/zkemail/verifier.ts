import { Temporal } from "temporal-polyfill";

import { verifyDkim } from "./dkim";
import {
  computeClaimHashes,
  computeDisputeHashes,
  computeReceiptHashes,
  eventKey,
  normalizeEmail,
  parseBuyerDispute,
  parseListingReceipt,
  parseSellerClaim,
} from "./parsers";
import type {
  BuyerDisputeEmail,
  ClaimExpectations,
  ClaimHashes,
  DisputeExpectations,
  DisputeHashes,
  DkimKeyResolver,
  DkimResult,
  ListingExpectations,
  ListingReceipt,
  ParseResult,
  PolicyFailureReason,
  ReceiptHashes,
  SellerClaimEmail,
  Verification,
} from "./types";

type VerifiedDkim = Extract<DkimResult, { ok: true }>;

export interface VerifierContext {
  resolver: DkimKeyResolver;
  nowMs?: number;
}

async function verifyAndParse<T>(
  raw: string,
  context: VerifierContext,
  parse: (dkim: VerifiedDkim) => ParseResult<T>,
): Promise<
  { ok: true; dkim: VerifiedDkim; email: T } | Extract<Verification<T, never>, { ok: false }>
> {
  const dkim = await verifyDkim(raw, context);
  if (!dkim.ok) return { ok: false, stage: "dkim", reason: dkim.reason, detail: dkim.detail };
  const parsed = parse(dkim);
  if (!parsed.ok) return { ok: false, stage: "parse", reason: parsed.reason };
  return { ok: true, dkim, email: parsed.value };
}

function policyFailure(reason: PolicyFailureReason) {
  return { ok: false, stage: "policy", reason } as const;
}

function acceptedBeforeLock(acceptedAtIso: string, lockedAtIso: string): boolean {
  return (
    Temporal.Instant.compare(
      Temporal.Instant.from(acceptedAtIso),
      Temporal.Instant.from(lockedAtIso),
    ) < 0
  );
}

/** Seller pre-listing proof: a DKIM-signed order receipt naming the seat being sold. */
export async function verifyListingReceipt(
  raw: string,
  context: VerifierContext,
  expectations: ListingExpectations = {},
): Promise<Verification<ListingReceipt, ReceiptHashes>> {
  const result = await verifyAndParse(raw, context, parseListingReceipt);
  if (!result.ok) return result;
  if (expectations.eventKey && expectations.eventKey !== eventKey(result.email.event))
    return policyFailure("event-mismatch");
  return {
    ok: true,
    dkimDomain: result.dkim.domain,
    dkimSelector: result.dkim.selector,
    email: result.email,
    hashes: computeReceiptHashes(result.email),
  };
}

/** Seller anti-ghosting claim: provider's signed "Transfer Accepted" email after the escrow lock. */
export async function verifySellerClaim(
  raw: string,
  context: VerifierContext,
  expectations: ClaimExpectations,
): Promise<Verification<SellerClaimEmail, ClaimHashes>> {
  const result = await verifyAndParse(raw, context, parseSellerClaim);
  if (!result.ok) return result;
  if (eventKey(result.email.event) !== expectations.eventKey)
    return policyFailure("event-mismatch");
  if (acceptedBeforeLock(result.email.acceptedAtIso, expectations.lockedAtIso))
    return policyFailure("accepted-before-lock");
  return {
    ok: true,
    dkimDomain: result.dkim.domain,
    dkimSelector: result.dkim.selector,
    email: result.email,
    hashes: computeClaimHashes(result.email, result.dkim),
  };
}

/** Buyer dispute proof: the buyer's own signed acceptance email carrying the delivered seat. */
export async function verifyBuyerDispute(
  raw: string,
  context: VerifierContext,
  expectations: DisputeExpectations,
): Promise<Verification<BuyerDisputeEmail, DisputeHashes>> {
  const result = await verifyAndParse(raw, context, parseBuyerDispute);
  if (!result.ok) return result;
  if (eventKey(result.email.event) !== expectations.eventKey)
    return policyFailure("event-mismatch");
  if (normalizeEmail(result.email.buyerEmail) !== normalizeEmail(expectations.buyerEmail))
    return policyFailure("buyer-email-mismatch");
  if (acceptedBeforeLock(result.email.acceptedAtIso, expectations.lockedAtIso))
    return policyFailure("accepted-before-lock");
  return {
    ok: true,
    dkimDomain: result.dkim.domain,
    dkimSelector: result.dkim.selector,
    email: result.email,
    hashes: computeDisputeHashes(result.email, result.dkim),
  };
}
