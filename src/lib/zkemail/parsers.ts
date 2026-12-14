// provider templates and extractors share one set of regex helpers
/* oxlint-disable max-lines */
import { Temporal } from "temporal-polyfill";

import { asHex32 } from "../../server/chain/brands";
import {
  CanonError,
  MASK_POLICY,
  bytesToText,
  canonDate,
  canonEventName,
  canonSeatField,
  eventKeyHash,
  emailNullifier,
  expandSeats,
  nameHintHash,
  normEmail,
  recipientHintHashFromMasked,
  seatHash,
  keccakText,
} from "../../shared/canonical";
import type { Hex32, ProviderName } from "../../shared/canonical";
import { extractAddress } from "./dkim";
import { extractReadableBody } from "./mime";
import type {
  DkimResult,
  EmailKindName,
  ParseFailureReason,
  ParseResult,
  ProviderKey,
  VerifiedEmail,
  VerifiedTicket,
} from "./types";

type VerifiedDkim = Extract<DkimResult, { ok: true }>;

export { MASK_POLICY };

/** DKIM `d=` allowlist per provider. FIXTURE-PENDING values. */
export const PROVIDER_DOMAINS: Record<ProviderKey, readonly string[]> = {
  ticketmaster: ["ticketmaster.com", "email.ticketmaster.com"],
  axs: ["axs.com", "email.axs.com"],
  demo: ["demo-mail.passvouch.app"],
};

export const DEMO_DKIM_DOMAIN = "demo-mail.passvouch.app";
export const DEMO_DKIM_SELECTOR = "pv1";

export const PROVIDER_NAME: Record<ProviderKey, ProviderName> = {
  ticketmaster: "TICKETMASTER",
  axs: "AXS",
  demo: "DEMO",
};

export function allowedDkimDomains(allowDemo: boolean): string[] {
  const providers: ProviderKey[] = allowDemo
    ? ["ticketmaster", "axs", "demo"]
    : ["ticketmaster", "axs"];
  return providers.flatMap((provider) => PROVIDER_DOMAINS[provider]);
}

export function providerOfDomain(domain: string): ProviderKey | null {
  for (const provider of ["ticketmaster", "axs", "demo"] as const)
    if (PROVIDER_DOMAINS[provider].includes(domain)) return provider;
  return null;
}

/** Subject classifiers per provider and kind. FIXTURE-PENDING. */
const TICKETMASTER_SUBJECTS: Record<EmailKindName, RegExp> = {
  listing_receipt:
    /(order (confirmation|confirmed)|you got (the )?tickets|your tickets are (ready|confirmed))/i,
  seller_transfer_accepted:
    /(transfer(red)? .*accepted|accepted your (ticket )?transfer|tickets? (have|has) been accepted)/i,
  buyer_transfer_accepted:
    /(you('ve| have) accepted|tickets? (are )?in your account|transfer complete)/i,
};

const AXS_SUBJECTS: Record<EmailKindName, RegExp> = {
  listing_receipt: /(order confirmation|your axs order|you're going)/i,
  seller_transfer_accepted: /(transfer (was )?accepted|accepted your tickets)/i,
  buyer_transfer_accepted: /(you('ve| have) accepted|tickets? added to your account)/i,
};

const SUBJECTS: Record<ProviderKey, Record<EmailKindName, RegExp>> = {
  ticketmaster: TICKETMASTER_SUBJECTS,
  axs: AXS_SUBJECTS,
  demo: TICKETMASTER_SUBJECTS,
};

const KIND_ORDER: readonly EmailKindName[] = [
  "buyer_transfer_accepted",
  "seller_transfer_accepted",
  "listing_receipt",
];

export function classifySubject(provider: ProviderKey, subject: string): EmailKindName | null {
  return KIND_ORDER.find((kind) => SUBJECTS[provider][kind].test(subject)) ?? null;
}

const MONTH_WORD = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\b/i;
const LABELLED_DATE = /^\s*(?:event\s+)?(?:date|when)\s*[:-]\s*(.+?)\s*$/im;
const NOT_EVENT_DATE = /order|placed|purchas|received|sent on/i;

function extractEventName(text: string, heading: string | null): string | null {
  const labelled = /^\s*Event\s*[:-]\s*(.+?)\s*$/im.exec(text)?.[1];
  if (labelled) return labelled;
  const intro = /You got (?:the )?tickets to[ \t]*[:-]?[ \t]*\n?[ \t]*([^\n]+)/i.exec(text)?.[1];
  if (intro) return intro.replace(/[!.]\s*$/, "").trim();
  return heading?.replace(/^You got (?:the )?tickets to\s*/i, "").replace(/[!.]\s*$/, "") || null;
}

function extractDateLine(text: string): string | null {
  const labelled = LABELLED_DATE.exec(text)?.[1];
  if (labelled) return labelled;
  return (
    text
      .split("\n")
      .find(
        (line) => MONTH_WORD.test(line) && /\b\d{4}\b/.test(line) && !NOT_EVENT_DATE.test(line),
      ) ?? null
  );
}

function extractVenue(text: string): string | null {
  return /^\s*(?:Venue|Location|Where)\s*[:-]\s*(.+?)\s*$/im.exec(text)?.[1] ?? null;
}

const SEAT_BLOCK =
  /\bSec(?:tion)?\b\.?\s*:?\s*([^,|\n]+?)\s*[,|]?\s*\bRow\b\.?\s*:?\s*([^,|\n]+?)\s*[,|]?\s*\bSeats?\b\.?\s*:?\s*([^\n|]+)/gi;

interface RawSeat {
  sectionDisplay: string;
  rowDisplay: string;
  seatDisplay: string;
}

function extractRawSeats(text: string): RawSeat[] {
  const seats: RawSeat[] = [];
  for (const block of text.matchAll(SEAT_BLOCK)) {
    const [, section = "", row = "", list = ""] = block;
    for (const seat of expandSeats(list.trim()))
      seats.push({ sectionDisplay: section.trim(), rowDisplay: row.trim(), seatDisplay: seat });
  }
  return seats;
}

function toTickets(
  provider: ProviderName,
  eventName: string,
  eventDate: string,
  raw: readonly RawSeat[],
): VerifiedTicket[] {
  if (raw.length > 8) throw new CanonError("EMAIL_TICKET_UNSUPPORTED", "more than 8 seats");
  return raw.map((seat, index) => {
    const section = bytesToText(canonSeatField(seat.sectionDisplay, "section"));
    const row = bytesToText(canonSeatField(seat.rowDisplay, "row"));
    const seatField = bytesToText(canonSeatField(seat.seatDisplay, "seat"));
    return {
      index,
      ...seat,
      section,
      row,
      seat: seatField,
      seatHash: seatHash(provider, eventName, eventDate, { section, row, seat: seatField }),
    };
  });
}

function failure<T>(reason: ParseFailureReason, extra?: object): ParseResult<T> {
  return { ok: false, stage: "parse", reason, ...extra };
}

/** Parses a seconds timestamp from an RFC 5322 `Date` header without the legacy `Date` API. */
export function parseHeaderDate(value: string): string | null {
  const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  const match =
    /(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?\s*([+-]\d{4}|GMT|UTC|Z)?/.exec(
      value,
    );
  const month = months.indexOf(match?.[2]?.toLowerCase() ?? "") + 1;
  if (!match || month === 0) return null;
  const zone = match[7] ?? "+0000";
  const offset = /^[+-]/.test(zone) ? `${zone.slice(0, 3)}:${zone.slice(3)}` : "+00:00";
  const iso = `${match[3]}-${String(month).padStart(2, "0")}-${(match[1] ?? "").padStart(2, "0")}T${match[4]}:${match[5]}:${match[6] ?? "00"}${offset}`;
  try {
    return Temporal.Instant.from(iso).toString();
  } catch {
    return null;
  }
}

function emailTimestampSeconds(dkim: VerifiedDkim): number | null {
  if (dkim.signedAt)
    return Math.floor(Temporal.Instant.from(dkim.signedAt).epochMilliseconds / 1000);
  const header = dkim.signed.first("date");
  const iso = header ? parseHeaderDate(header) : null;
  return iso ? Math.floor(Temporal.Instant.from(iso).epochMilliseconds / 1000) : null;
}

export interface ParseOptions {
  /** Whether `demo-mail.passvouch.app` counts as a provider (testnet and simulator only). */
  allowDemo: boolean;
  expectedKind?: EmailKindName;
  rawSha256: string;
}

function signedHeaders(dkim: VerifiedDkim): { subject: string; to: string; date: string } | null {
  const subject = dkim.signed.first("subject");
  const to = dkim.signed.first("to");
  const date = dkim.signed.first("date");
  return subject !== undefined && to && date ? { subject, to, date } : null;
}

/**
 * Classifies the verified email and extracts its §5.3 fields, canonicalizes (§5.2) and hashes
 * (§1.5). Only DKIM-signed header instances are trusted.
 */
export function parseVerifiedEmail(
  dkim: VerifiedDkim,
  options: ParseOptions,
): ParseResult<VerifiedEmail> {
  const provider = providerOfDomain(dkim.domain);
  if (!provider || (provider === "demo" && !options.allowDemo)) return failure("unknown-provider");
  const headers = signedHeaders(dkim);
  const timestamp = emailTimestampSeconds(dkim);
  if (!headers || timestamp === null) return failure("unsigned-required-header");
  const detected = classifySubject(provider, headers.subject);
  if (options.expectedKind && detected !== options.expectedKind)
    return failure("wrong-email-kind", { expected: options.expectedKind, detected });
  if (!detected) return failure("wrong-email-kind", { detected: null });
  try {
    return buildEmail(dkim, provider, detected, headers.to, timestamp, options);
  } catch (error) {
    if (error instanceof CanonError)
      return failure(
        error.code === "EMAIL_TICKET_UNSUPPORTED" ? "ticket-unsupported" : "missing-event",
      );
    throw error;
  }
}

function buildEmail(
  dkim: VerifiedDkim,
  provider: ProviderKey,
  kind: EmailKindName,
  toHeader: string,
  emailTimestamp: number,
  options: ParseOptions,
): ParseResult<VerifiedEmail> {
  const { text, heading } = extractReadableBody(dkim.headers, dkim.body);
  const providerName = PROVIDER_NAME[provider];
  const eventName = extractEventName(text, heading);
  if (!eventName) return failure("missing-event");
  const dateLine = extractDateLine(text);
  if (!dateLine) return failure("missing-date");
  const date = canonDate(dateLine);
  const eventNameCanonical = bytesToText(canonEventName(eventName));
  const rawSeats = extractRawSeats(text);
  if (kind !== "seller_transfer_accepted" && rawSeats.length === 0) return failure("missing-seat");
  const tickets = toTickets(providerName, eventNameCanonical, date.iso, rawSeats);
  const toAddress = extractAddress(toHeader);
  if (!toAddress) return failure("missing-recipient");
  const maskedRecipient =
    /(?:accepted by|sent to)\s*:?\s*([A-Za-z0-9._%+\-*•·]+@[A-Za-z0-9.\-*•·]+)/i
      .exec(text)?.[1]
      ?.replace(/\.$/, "");
  const greeting = /^\s*Hi\s+([^,\n]+),/im.exec(text)?.[1];
  const sender = /\bfrom ([A-Za-z][^\n]*?) (?:has )?sent\b/i.exec(text)?.[1];
  const nameSource =
    kind === "listing_receipt" ? greeting : kind === "buyer_transfer_accepted" ? sender : null;
  return {
    ok: true,
    value: {
      kind,
      provider,
      providerName,
      dkimDomain: dkim.domain,
      dkimSelector: dkim.selector,
      dkimPublicKeyHash: asHex32(dkim.publicKeyHash),
      rawSha256: options.rawSha256,
      emailNullifier: emailNullifier(dkim.signature),
      emailTimestamp,
      toEmailHash: keccakText(normEmail(toAddress)),
      eventNameDisplay: eventName,
      eventNameCanonical,
      eventDate: date.iso,
      eventDay: date.day,
      venueDisplay: extractVenue(text),
      eventKeyHash: eventKeyHash(providerName, eventNameCanonical, date.iso),
      tickets,
      recipientHintHash:
        kind === "seller_transfer_accepted" && maskedRecipient
          ? recipientHintHashFromMasked(maskedRecipient)
          : null,
      nameHintHash: nameSource ? nonZero(nameHintHash(nameSource)) : null,
    },
  };
}

const ZERO = `0x${"0".repeat(64)}`;

function nonZero(hash: Hex32): Hex32 | null {
  return hash === ZERO ? null : hash;
}
