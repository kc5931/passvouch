import type { DealStatus } from "~/shared/deal-status";
import type { DealViewT } from "~/shared/schemas";

type Role = DealViewT["viewerRole"];

export const TERMINAL_STATUSES: readonly DealStatus[] = ["released", "refunded", "cancelled"];
export const ACTIVE_TRACKER_STATUSES: readonly DealStatus[] = [
  "funded",
  "transferred",
  "refundable",
  "claim_pending",
  "claim_finalizable",
];

export function isTerminal(status: DealStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export function isTracking(status: DealStatus): boolean {
  return ACTIVE_TRACKER_STATUSES.includes(status);
}

/** Short status text for lists and tags. Never color alone. */
export function statusTag(status: DealStatus, role: Role): string {
  switch (status) {
    case "pending_open":
      return "Preparing";
    case "open":
      return "Open";
    case "reserved":
      return "Checking out";
    case "funded":
      return role === "seller" ? "Send the ticket" : "Payment held";
    case "transferred":
      return "Transferring";
    case "refundable":
      return "Refund available";
    case "claim_pending":
      return "Checking email";
    case "claim_finalizable":
      return "Ready to finish";
    case "released":
      return "Complete";
    case "refunded":
      return "Refunded";
    case "cancelled":
      return "Cancelled";
    default:
      return "Open";
  }
}

export function roleLabel(status: DealStatus, role: Role): string {
  if (role === "visitor") return "Viewing";
  if (role === "seller") return status === "released" ? "Sold" : "Selling";
  return status === "released" ? "Bought" : "Buying";
}

/** Why a deal ended, in plain words. Only seat_mismatch_proven may mention the seat. */
export function resolutionCopy(
  reason: NonNullable<DealViewT["resolution"]>["reason"],
  role: Role,
  provider: string,
): string {
  switch (reason) {
    case "buyer_confirmed":
      return "The buyer confirmed the ticket arrived.";
    case "claim_finalized":
      return "The review period ended with no problems reported.";
    case "seat_mismatch_proven":
      return `Your ${provider} email showed a different seat from the one you bought.`;
    case "transfer_window_expired":
      return "The seller did not send the ticket in time.";
    case "inspect_window_expired":
      return "The inspection period ended.";
    case "seller_cancelled":
      return role === "seller"
        ? "You cancelled this listing."
        : "The seller cancelled this listing.";
    case "seller_refunded":
      return "The seller refunded the payment.";
    default:
      return "This swap has ended.";
  }
}
