import { keccak256, toBytes } from "viem";

import { eventKey, normalizeEmail, normalizeSeat } from "./normalize";
import type {
  BuyerDisputeEmail,
  ClaimHashes,
  DisputeHashes,
  DisputeVerdict,
  DkimResult,
  EventIdentity,
  ListingReceipt,
  ReceiptHashes,
  SeatLocation,
  SellerClaimEmail,
  TicketProvider,
} from "./types";

type VerifiedDkim = Extract<DkimResult, { ok: true }>;

function hash(domain: string, ...fields: string[]): `0x${string}` {
  return keccak256(
    toBytes(
      [`passvouch.${domain}.v1`, ...fields.map((field) => field.replaceAll("|", " "))].join("|"),
    ),
  );
}

export function computeSeatHash(
  provider: TicketProvider,
  event: EventIdentity,
  seat: SeatLocation,
): `0x${string}` {
  const normalized = normalizeSeat(seat);
  return hash(
    "seat",
    provider,
    eventKey(event),
    normalized.section,
    normalized.row,
    normalized.seat,
  );
}

export function computeReceiptHashes(receipt: ListingReceipt): ReceiptHashes {
  const seatHash = computeSeatHash(receipt.provider, receipt.event, receipt.seat);
  return {
    seatHash,
    listingNullifier: hash("listing", receipt.provider, receipt.orderId, seatHash),
  };
}

export function computeAcceptNullifier(
  provider: TicketProvider,
  dkim: VerifiedDkim,
): `0x${string}` {
  return hash("accept", provider, dkim.signed.first("message-id") ?? "", dkim.bodyHash);
}

export function computeClaimHashes(claim: SellerClaimEmail, dkim: VerifiedDkim): ClaimHashes {
  return { acceptNullifier: computeAcceptNullifier(claim.provider, dkim) };
}

export function computeBuyerEmailHash(email: string): `0x${string}` {
  return hash("email", normalizeEmail(email));
}

export function computeDisputeHashes(
  dispute: BuyerDisputeEmail,
  dkim: VerifiedDkim,
): DisputeHashes {
  return {
    seatHash: computeSeatHash(dispute.provider, dispute.event, dispute.seat),
    acceptNullifier: computeAcceptNullifier(dispute.provider, dkim),
    buyerEmailHash: computeBuyerEmailHash(dispute.buyerEmail),
  };
}

/** Wrong-seat dispute rule: the contract refunds the buyer when `proved_seat != agreed_seat`. */
export function compareSeats(agreed: SeatLocation, proved: SeatLocation): DisputeVerdict {
  const left = normalizeSeat(agreed);
  const right = normalizeSeat(proved);
  const differences = (["section", "row", "seat"] as const).filter(
    (field) => left[field] !== right[field],
  );
  return { sellerFraud: differences.length > 0, differences };
}
