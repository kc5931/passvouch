import type { DealStatus } from "~/shared/deal-status";
import type { DealViewT } from "~/shared/schemas";

type Role = DealViewT["viewerRole"];

export type TagTone = "action" | "fern" | "muted" | "peach" | "gold";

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
export function statusTag(status: DealStatus, role: Role): { label: string; tone: TagTone } {
  switch (status) {
    case "pending_open":
      return { label: "Preparing", tone: "muted" };
    case "open":
      return { label: "Open", tone: "fern" };
    case "reserved":
      return { label: "Checking out", tone: "gold" };
    case "funded":
      return role === "seller"
        ? { label: "Send the ticket", tone: "action" }
        : { label: "Payment held", tone: "action" };
    case "transferred":
      return { label: "Transferring", tone: "action" };
    case "refundable":
      return { label: "Refund available", tone: "gold" };
    case "claim_pending":
      return { label: "Checking email", tone: "action" };
    case "claim_finalizable":
      return { label: "Ready to finish", tone: "gold" };
    case "released":
      return { label: "Complete", tone: "fern" };
    case "refunded":
      return { label: "Refunded", tone: "muted" };
    case "cancelled":
      return { label: "Cancelled", tone: "muted" };
    default:
      return { label: "Open", tone: "muted" };
  }
}

/** `Buying, Seat 7` or `Sold, Seat 9`. */
export function roleLine(status: DealStatus, role: Role, seat: string): string {
  const done = status === "released";
  const verb = role === "seller" ? (done ? "Sold" : "Selling") : done ? "Bought" : "Buying";
  return `${role === "visitor" ? "Viewing" : verb}, Seat ${seat}`;
}

/** Why a deal ended, in plain words. Only seat_mismatch_proven may mention the seat. */
export function resolutionCopy(
  reason: NonNullable<DealViewT["resolution"]>["reason"],
  role: Role,
  provider: string,
): string {
  switch (reason) {
    case "buyer_confirmed":
      return "The buyer confirmed the tickets arrived.";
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
