import type { MessageSpec } from "./signer";
import type { EmailKindName, ProviderKey } from "./types";

/**
 * Ticketmaster-shaped message bodies matching the §5.3 extraction contract. Used by the test
 * fixtures and by the testnet demo generator, so both exercise the real verify path.
 */

export interface SampleSeat {
  section: string;
  row: string;
  /** Raw seat text, e.g. `7` or `5-7`. */
  seat: string;
}

export interface SampleEvent {
  name: string;
  /** Free-form line as printed in the email, e.g. `Sat • Jun 13, 2026 • 7:00 PM`. */
  dateLine: string;
  venue?: string;
}

export interface SampleBase {
  provider: ProviderKey;
  messageId: string;
  /** RFC 5322 `Date:` value. */
  date: string;
  to: string;
  event: SampleEvent;
}

export interface ListingSample extends SampleBase {
  ownerFirstName: string;
  seats: readonly SampleSeat[];
  orderId?: string;
}

export interface SellerAcceptedSample extends SampleBase {
  maskedRecipient: string;
  seats?: readonly SampleSeat[];
}

export interface BuyerAcceptedSample extends SampleBase {
  senderFirstName: string;
  seats: readonly SampleSeat[];
}

const SENDERS: Record<ProviderKey, { from: string; messageHost: string }> = {
  ticketmaster: {
    from: "Ticketmaster <noreply@email.ticketmaster.com>",
    messageHost: "email.ticketmaster.com",
  },
  axs: { from: "AXS <noreply@axs.com>", messageHost: "axs.com" },
  demo: {
    from: "PassVouch Demo <tickets@demo-mail.passvouch.app>",
    messageHost: "demo-mail.passvouch.app",
  },
};

const SUBJECTS: Record<ProviderKey, Record<EmailKindName, string>> = {
  ticketmaster: {
    listing_receipt: "Order Confirmed",
    seller_transfer_accepted: "Transfer Accepted",
    buyer_transfer_accepted: "You've accepted your tickets",
  },
  axs: {
    listing_receipt: "Your AXS Order Confirmation",
    seller_transfer_accepted: "Transfer was accepted",
    buyer_transfer_accepted: "You've accepted your tickets",
  },
  demo: {
    listing_receipt: "Order Confirmed",
    seller_transfer_accepted: "Transfer Accepted",
    buyer_transfer_accepted: "You've accepted your tickets",
  },
};

function eventLines(event: SampleEvent): string[] {
  return [
    `Event: ${event.name}`,
    `Date: ${event.dateLine}`,
    ...(event.venue ? [`Venue: ${event.venue}`] : []),
  ];
}

function seatLines(seats: readonly SampleSeat[]): string[] {
  return seats.map((seat) => `Sec ${seat.section}, Row ${seat.row}, Seat ${seat.seat}`);
}

function envelope(base: SampleBase, kind: EmailKindName, lines: readonly string[]): MessageSpec {
  const sender = SENDERS[base.provider];
  return {
    from: sender.from,
    to: base.to,
    subject: SUBJECTS[base.provider][kind],
    date: base.date,
    messageId: `<${base.messageId}@${sender.messageHost}>`,
    lines,
  };
}

export function listingReceiptMessage(sample: ListingSample): MessageSpec {
  return envelope(sample, "listing_receipt", [
    `Hi ${sample.ownerFirstName},`,
    "Your order is confirmed.",
    `Order #: ${sample.orderId ?? "41-12345/NCA"}`,
    ...eventLines(sample.event),
    ...seatLines(sample.seats),
    "Total: $412.00",
  ]);
}

export function sellerAcceptedMessage(sample: SellerAcceptedSample): MessageSpec {
  return envelope(sample, "seller_transfer_accepted", [
    "Transfer Accepted",
    `Your tickets were accepted by ${sample.maskedRecipient}`,
    ...eventLines(sample.event),
    ...seatLines(sample.seats ?? []),
  ]);
}

export function buyerAcceptedMessage(sample: BuyerAcceptedSample): MessageSpec {
  return envelope(sample, "buyer_transfer_accepted", [
    "You've accepted your tickets.",
    `Transfer from ${sample.senderFirstName} sent you ${sample.seats.length} ticket`,
    ...eventLines(sample.event),
    ...seatLines(sample.seats),
    "Your tickets are in your account.",
  ]);
}
