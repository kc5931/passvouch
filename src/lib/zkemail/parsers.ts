import { Temporal } from "temporal-polyfill";

import { extractAddress } from "./dkim";
import { extractReadableText } from "./mime";
import { normalizeSeat } from "./normalize";
import type {
  BuyerDisputeEmail,
  DkimResult,
  EventIdentity,
  ListingReceipt,
  ParseFailureReason,
  ParseResult,
  SeatLocation,
  SellerClaimEmail,
  TicketProvider,
} from "./types";

export * from "./hashes";
export * from "./normalize";

const PROVIDERS = ["ticketmaster", "axs"] as const;

type VerifiedDkim = Extract<DkimResult, { ok: true }>;

/** Sender domains per provider. Unverified assumption until a real .eml confirms the From domains. */
const PROVIDER_DOMAINS: Record<TicketProvider, readonly string[]> = {
  ticketmaster: ["ticketmaster.com"],
  axs: ["axs.com"],
};

interface Template {
  order: RegExp;
  event: RegExp;
  date: RegExp;
  venue: RegExp;
  seat: RegExp;
}

/**
 * Body extractors per provider. Layouts are modelled on the public email shape (labelled lines) and
 * are the single place to retune once real Ticketmaster/AXS samples arrive.
 */
const SEAT_PATTERN =
  /Sec(?:tion)?\.?\s*:?\s*([A-Z0-9]+)\W+Row\s*:?\s*([A-Z0-9]+)\W+Seats?\s*:?\s*(\d+(?:\s*(?:-|,|to)\s*\d+)*)/i;

const TEMPLATES: Record<TicketProvider, Template> = {
  ticketmaster: {
    order: /Order\s*(?:#|No\.?|Number)\s*:?\s*([A-Z0-9][A-Z0-9\-/]{3,})/i,
    event: /^[ \t]*Event:[ \t]*(.+?)[ \t]*$/im,
    date: /^[ \t]*Date:[ \t]*(.+?)[ \t]*$/im,
    venue: /^[ \t]*(?:Venue|Location):[ \t]*(.+?)[ \t]*$/im,
    seat: SEAT_PATTERN,
  },
  axs: {
    order: /(?:Order|Confirmation)\s*(?:#|No\.?|Number)\s*:?\s*([A-Z0-9][A-Z0-9\-/]{3,})/i,
    event: /^[ \t]*Event:[ \t]*(.+?)[ \t]*$/im,
    date: /^[ \t]*Date:[ \t]*(.+?)[ \t]*$/im,
    venue: /^[ \t]*(?:Venue|Location):[ \t]*(.+?)[ \t]*$/im,
    seat: SEAT_PATTERN,
  },
};

const SELLER_MARKER = /accepted\s+your\s+(?:tickets?|transfer)/i;
const BUYER_MARKER = /you(?:'ve|\s+have)?\s+accepted/i;

const MONTHS: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

export function detectProvider(fromHeader: string | undefined): TicketProvider | null {
  const domain = extractAddress(fromHeader ?? "")?.split("@")[1];
  if (!domain) return null;
  for (const provider of PROVIDERS)
    if (
      PROVIDER_DOMAINS[provider].some(
        (allowed) => domain === allowed || domain.endsWith(`.${allowed}`),
      )
    )
      return provider;
  return null;
}

function failure<T>(reason: ParseFailureReason): ParseResult<T> {
  return { ok: false, reason };
}

function parseEventDate(text: string): string | null {
  const match =
    /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})(?:[^\d]+(\d{1,2}):(\d{2})\s*(AM|PM)?)?/i.exec(
      text,
    );
  if (!match) return null;
  const month = MONTHS[match[1]?.toLowerCase() ?? ""];
  if (!month) return null;
  const day = (match[2] ?? "").padStart(2, "0");
  const meridiem = match[6]?.toUpperCase();
  let hour = Number(match[4] ?? "0");
  if (meridiem === "PM" && hour < 12) hour += 12;
  if (meridiem === "AM" && hour === 12) hour = 0;
  return `${match[3]}-${month}-${day}T${String(hour).padStart(2, "0")}:${match[5] ?? "00"}`;
}

/** Parses an RFC 5322 `Date` header to a UTC instant string without the legacy `Date` API. */
export function parseHeaderDate(value: string): string | null {
  const match =
    /(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?\s*([+-]\d{4}|GMT|UTC|Z)?/.exec(
      value,
    );
  const month = MONTHS[match?.[2]?.toLowerCase() ?? ""];
  if (!match || !month) return null;
  const zone = match[7] ?? "+0000";
  const offset = /^[+-]/.test(zone) ? `${zone.slice(0, 3)}:${zone.slice(3)}` : "+00:00";
  const iso = `${match[3]}-${month}-${(match[1] ?? "").padStart(2, "0")}T${match[4]}:${match[5]}:${match[6] ?? "00"}${offset}`;
  try {
    return Temporal.Instant.from(iso).toString();
  } catch {
    return null;
  }
}

function extractEvent(template: Template, text: string): ParseResult<EventIdentity> {
  const name = template.event.exec(text)?.[1]?.trim();
  if (!name) return failure("missing-event");
  const dateLine = template.date.exec(text)?.[1];
  const startsAtLocal = dateLine ? parseEventDate(dateLine) : null;
  if (!startsAtLocal) return failure("missing-date");
  return {
    ok: true,
    value: { name, startsAtLocal, venue: template.venue.exec(text)?.[1]?.trim() ?? null },
  };
}

function extractSeat(template: Template, text: string): ParseResult<SeatLocation> {
  const match = template.seat.exec(text);
  if (!match?.[1] || !match[2] || !match[3]) return failure("missing-seat");
  return { ok: true, value: normalizeSeat({ section: match[1], row: match[2], seat: match[3] }) };
}

interface ReadyEmail {
  provider: TicketProvider;
  template: Template;
  text: string;
}

function prepare(dkim: VerifiedDkim): ParseResult<ReadyEmail> {
  const provider = detectProvider(dkim.signed.first("from"));
  if (!provider) return failure("unknown-provider");
  return {
    ok: true,
    value: {
      provider,
      template: TEMPLATES[provider],
      text: extractReadableText(dkim.headers, dkim.body),
    },
  };
}

export function parseListingReceipt(dkim: VerifiedDkim): ParseResult<ListingReceipt> {
  const ready = prepare(dkim);
  if (!ready.ok) return ready;
  const { provider, template, text } = ready.value;
  if (SELLER_MARKER.test(text) || BUYER_MARKER.test(text)) return failure("wrong-email-kind");
  const orderId = template.order.exec(text)?.[1];
  if (!orderId) return failure("missing-order-id");
  const event = extractEvent(template, text);
  if (!event.ok) return event;
  const seat = extractSeat(template, text);
  if (!seat.ok) return seat;
  return {
    ok: true,
    value: {
      kind: "listing-receipt",
      provider,
      orderId: orderId.toUpperCase(),
      event: event.value,
      seat: seat.value,
    },
  };
}

function signedAcceptanceTime(dkim: VerifiedDkim): ParseResult<string> {
  const header = dkim.signed.first("date");
  if (!header || !dkim.signed.first("message-id")) return failure("unsigned-required-header");
  const iso = parseHeaderDate(header);
  return iso ? { ok: true, value: iso } : failure("unsigned-required-header");
}

export function parseSellerClaim(dkim: VerifiedDkim): ParseResult<SellerClaimEmail> {
  const ready = prepare(dkim);
  if (!ready.ok) return ready;
  const { provider, template, text } = ready.value;
  if (!SELLER_MARKER.test(text)) return failure("wrong-email-kind");
  const event = extractEvent(template, text);
  if (!event.ok) return event;
  const acceptedAt = signedAcceptanceTime(dkim);
  if (!acceptedAt.ok) return acceptedAt;
  const masked =
    /([A-Za-z0-9._*+-]+@[A-Za-z0-9.*-]+)\s+(?:has\s+)?accepted/i.exec(text)?.[1] ?? null;
  return {
    ok: true,
    value: {
      kind: "seller-transfer-accepted",
      provider,
      event: event.value,
      maskedRecipient: masked,
      acceptedAtIso: acceptedAt.value,
    },
  };
}

export function parseBuyerDispute(dkim: VerifiedDkim): ParseResult<BuyerDisputeEmail> {
  const ready = prepare(dkim);
  if (!ready.ok) return ready;
  const { provider, template, text } = ready.value;
  if (!BUYER_MARKER.test(text)) return failure("wrong-email-kind");
  const event = extractEvent(template, text);
  if (!event.ok) return event;
  const seat = extractSeat(template, text);
  if (!seat.ok) return seat;
  const acceptedAt = signedAcceptanceTime(dkim);
  if (!acceptedAt.ok) return acceptedAt;
  const recipient = dkim.signed.first("to");
  if (!recipient) return failure("unsigned-required-header");
  const buyerEmail = extractAddress(recipient);
  if (!buyerEmail) return failure("missing-recipient");
  return {
    ok: true,
    value: {
      kind: "buyer-transfer-accepted",
      provider,
      event: event.value,
      seat: seat.value,
      buyerEmail,
      acceptedAtIso: acceptedAt.value,
    },
  };
}
