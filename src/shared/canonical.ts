/* oxlint-disable max-lines */
import { keccak256 } from "viem";

/**
 * Byte-level canonicalization frozen in `docs/ARCHITECTURE_SPEC.md` §5.2. Every function operates
 * on UTF-8 bytes (never JS code points) so the Solidity port (`CanonicalTicket.sol`) is
 * byte-identical. Hash preimages follow §1.5 and are checked against
 * `contracts/test/vectors/canonical.json`.
 */

export type Hex = `0x${string}`;
export type Hex32 = Hex & { readonly __hex32: true };

const HEX32_PATTERN = /^0x[0-9a-f]{64}$/;

export function isHex32(value: string): value is Hex32 {
  return HEX32_PATTERN.test(value);
}

/** Validates and lowercases a 32-byte hex string into the `Hex32` brand. */
export function asHex32(value: string): Hex32 {
  const lower = value.toLowerCase();
  if (isHex32(lower)) return lower;
  throw new TypeError("Expected a 32-byte hex string.");
}

export type ProviderName = "TICKETMASTER" | "AXS" | "DEMO";

export type CanonErrorCode = "EMAIL_TICKET_UNSUPPORTED" | "EMAIL_UNREADABLE";

export class CanonError extends Error {
  constructor(
    readonly code: CanonErrorCode,
    detail: string,
  ) {
    super(`${code}: ${detail}`);
  }
}

export const ZERO_HASH = asHex32(`0x${"0".repeat(64)}`);
export const MAX_SEATS_PER_EMAIL = 8;
export const MAX_EVENT_NAME_BYTES = 128;
export const MAX_SEAT_FIELD_BYTES = 32;

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8");

export type ByteInput = Uint8Array | string;

export function toBytes(input: ByteInput): Uint8Array {
  return typeof input === "string" ? encoder.encode(input) : input;
}

export function bytesToText(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

export function concatBytes(...parts: ByteInput[]): Uint8Array {
  const chunks = parts.map(toBytes);
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

const SPACE = 0x20;

function ascii(text: string): number[] {
  return [...encoder.encode(text)];
}

interface Rule {
  pattern: number[];
  replacement: "separator" | "delete";
}

const SEPARATOR_ENTITIES = [
  "&amp;",
  "&#38;",
  "&#x26;",
  "&nbsp;",
  "&#160;",
  "&#xa0;",
  "&quot;",
  "&#34;",
  "&lt;",
  "&gt;",
];
const DELETE_ENTITIES = ["&#39;", "&#x27;", "&apos;", "&rsquo;", "&lsquo;", "&#8217;", "&#8216;"];
const SEPARATOR_BYTES = [
  [0xc2, 0xa0],
  [0xe2, 0x80, 0x90],
  [0xe2, 0x80, 0x91],
  [0xe2, 0x80, 0x92],
  [0xe2, 0x80, 0x93],
  [0xe2, 0x80, 0x94],
  [0xe2, 0x80, 0x95],
  [0xe2, 0x80, 0x9c],
  [0xe2, 0x80, 0x9d],
  [0xe2, 0x80, 0xa2],
  [0xe2, 0x80, 0xa6],
  [0xc2, 0xb7],
  [0xc2, 0xae],
  [0xc2, 0xa9],
  [0xe2, 0x84, 0xa2],
];
const DELETE_BYTES = [[0x27], [0xe2, 0x80, 0x98], [0xe2, 0x80, 0x99]];

const RULES: Rule[] = [
  ...SEPARATOR_ENTITIES.map((entity) => ({
    pattern: ascii(entity),
    replacement: "separator" as const,
  })),
  ...DELETE_ENTITIES.map((entity) => ({ pattern: ascii(entity), replacement: "delete" as const })),
  ...SEPARATOR_BYTES.map((pattern) => ({ pattern, replacement: "separator" as const })),
  ...DELETE_BYTES.map((pattern) => ({ pattern, replacement: "delete" as const })),
].toSorted((a, b) => b.pattern.length - a.pattern.length);

function lowerAscii(byte: number): number {
  return byte >= 0x41 && byte <= 0x5a ? byte + 0x20 : byte;
}

function matchesAt(bytes: Uint8Array, index: number, pattern: readonly number[]): boolean {
  if (index + pattern.length > bytes.length) return false;
  for (let offset = 0; offset < pattern.length; offset++)
    if (lowerAscii(bytes[index + offset] ?? 0) !== pattern[offset]) return false;
  return true;
}

function isAlphanumericByte(byte: number): boolean {
  return (byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x5a);
}

/** Step 1 to 3 of §5.2 `canonText`, without the length cap. */
export function canonText(input: ByteInput): Uint8Array {
  const bytes = toBytes(input);
  const mapped: number[] = [];
  let index = 0;
  while (index < bytes.length) {
    const rule = RULES.find((candidate) => matchesAt(bytes, index, candidate.pattern));
    if (rule) {
      if (rule.replacement === "separator") mapped.push(SPACE);
      index += rule.pattern.length;
      continue;
    }
    const byte = bytes[index] ?? 0;
    index += 1;
    if (byte >= 0x61 && byte <= 0x7a) mapped.push(byte - 0x20);
    else if (isAlphanumericByte(byte) || byte >= 0x80) mapped.push(byte);
    else mapped.push(SPACE);
  }
  const out: number[] = [];
  for (const byte of mapped)
    if (byte !== SPACE) out.push(byte);
    else if (out.length > 0 && out.at(-1) !== SPACE) out.push(SPACE);

  if (out.at(-1) === SPACE) out.pop();
  return Uint8Array.from(out);
}

function splitTokens(bytes: Uint8Array): Uint8Array[] {
  if (bytes.length === 0) return [];
  const tokens: Uint8Array[] = [];
  let start = 0;
  for (let index = 0; index <= bytes.length; index++)
    if (index === bytes.length || bytes[index] === SPACE) {
      tokens.push(bytes.subarray(start, index));
      start = index + 1;
    }

  return tokens;
}

function tokenText(token: Uint8Array): string {
  return bytesToText(token);
}

function joinTokens(tokens: readonly string[]): Uint8Array {
  return encoder.encode(tokens.join(" "));
}

/** Canonical event name, 1..128 bytes. */
export function canonEventName(input: ByteInput): Uint8Array {
  const out = canonText(input);
  if (out.length < 1 || out.length > MAX_EVENT_NAME_BYTES)
    throw new CanonError("EMAIL_UNREADABLE", "event name length");
  return out;
}

export type SeatField = "section" | "row" | "seat";

const PREFIXES: Record<SeatField, ReadonlySet<string>> = {
  section: new Set(["SECTION", "SEC", "SECT"]),
  row: new Set(["ROW"]),
  seat: new Set(["SEAT", "SEATS"]),
};
const GENERAL_ADMISSION = new Set(["GA", "GENERAL ADMISSION", "GEN ADM", "GEN ADMISSION"]);

function stripLeadingZeros(token: string): string {
  if (!/^[0-9]+$/.test(token)) return token;
  return token.replace(/^0+(?=.)/, "");
}

/** Canonical section, row, or seat field, 1..32 bytes. Rejects empty fields and general admission. */
export function canonSeatField(input: ByteInput, field: SeatField): Uint8Array {
  const tokens = splitTokens(canonText(input)).map(tokenText);
  const first = tokens[0];
  if (first !== undefined && PREFIXES[field].has(first)) tokens.shift();
  const out = joinTokens(tokens.map(stripLeadingZeros));
  if (out.length < 1 || out.length > MAX_SEAT_FIELD_BYTES)
    throw new CanonError("EMAIL_TICKET_UNSUPPORTED", `empty or oversized ${field}`);
  if (field === "section" && GENERAL_ADMISSION.has(bytesToText(out)))
    throw new CanonError("EMAIL_TICKET_UNSUPPORTED", "general admission");
  return out;
}

const SEATS_LABEL = /^\s*seats?\s*[:-]?\s*/i;
const SEAT_RANGE = /^\s*(\d{1,4})\s*(?:-|–)\s*(\d{1,4})\s*$/;
const SEAT_SPLIT = /\s*(?:,|&|\band\b)\s*/i;

/**
 * Expands a raw seat list ("Seats 5-7", "5, 6 & 7") into canonical seat strings, at most 8. A range
 * whose end is not 1..7 above its start is rejected rather than read as a single seat.
 */
export function expandSeats(input: ByteInput): string[] {
  const raw = bytesToText(toBytes(input)).replace(SEATS_LABEL, "");
  const range = SEAT_RANGE.exec(raw);
  if (range) {
    const start = Number(range[1]);
    const end = Number(range[2]);
    if (end - start < 1 || end - start > MAX_SEATS_PER_EMAIL - 1)
      throw new CanonError("EMAIL_TICKET_UNSUPPORTED", "seat range");
    return Array.from({ length: end - start + 1 }, (_, offset) => String(start + offset));
  }
  const parts = raw.split(SEAT_SPLIT).filter((part) => part.trim() !== "");
  if (parts.length === 0 || parts.length > MAX_SEATS_PER_EMAIL)
    throw new CanonError("EMAIL_TICKET_UNSUPPORTED", "seat list");
  return parts.map((part) => bytesToText(canonSeatField(part, "seat")));
}

const MONTHS = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
] as const;

export interface CanonDate {
  iso: string;
  /** Days since 1970-01-01. */
  day: number;
}

function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
}

function civilFromDays(days: number): { year: number; month: number; day: number } {
  const shifted = days + 719_468;
  const era = Math.floor(shifted / 146_097);
  const dayOfEra = shifted - era * 146_097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36_524) -
      Math.floor(dayOfEra / 146_096)) /
      365,
  );
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthIndex = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthIndex + 2) / 5) + 1;
  const month = monthIndex < 10 ? monthIndex + 3 : monthIndex - 9;
  return { year: yearOfEra + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

function buildDate(year: number, month: number, day: number): CanonDate {
  const days = daysFromCivil(year, month, day);
  const back = civilFromDays(days);
  if (year < 1970 || back.year !== year || back.month !== month || back.day !== day)
    throw new CanonError("EMAIL_UNREADABLE", "invalid calendar date");
  const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { iso, day: days };
}

function monthOfToken(token: string): number {
  if (token.length < 3) return 0;
  const index = MONTHS.findIndex((name) => name.startsWith(token) && token.length >= 3);
  return index + 1;
}

const ISO_PREFIX = /^\s*(\d{4})-(\d{2})-(\d{2})/;
const DAY_TOKEN = /^(\d{1,2})(?:ST|ND|RD|TH)?$/;

/** Canonical `YYYY-MM-DD` plus day number. Never infers a missing year. */
export function canonDate(input: ByteInput): CanonDate {
  const text = bytesToText(toBytes(input));
  const iso = ISO_PREFIX.exec(text);
  if (iso) return buildDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const tokens = splitTokens(canonText(input)).map(tokenText);
  const monthAt = tokens.findIndex((token) => monthOfToken(token) > 0);
  if (monthAt < 0) throw new CanonError("EMAIL_UNREADABLE", "missing month");
  const month = monthOfToken(tokens[monthAt] ?? "");
  const after = DAY_TOKEN.exec(tokens[monthAt + 1] ?? "");
  const before = DAY_TOKEN.exec(tokens[monthAt - 1] ?? "");
  const day = after?.[1] ?? before?.[1];
  const year = tokens.slice(monthAt + 1).find((token) => /^\d{4}$/.test(token));
  if (!day || !year) throw new CanonError("EMAIL_UNREADABLE", "missing day or year");
  return buildDate(Number(year), month, Number(day));
}

function isAsciiWhitespace(byte: number): boolean {
  return byte === 0x20 || (byte >= 0x09 && byte <= 0x0d);
}

function trimAscii(bytes: Uint8Array): Uint8Array {
  let start = 0;
  let end = bytes.length;
  while (start < end && isAsciiWhitespace(bytes[start] ?? 0)) start++;
  while (end > start && isAsciiWhitespace(bytes[end - 1] ?? 0)) end--;
  return bytes.subarray(start, end);
}

/** Lowercased `local@domain` from a bare address or an `Name <addr>` header value. */
export function normEmail(input: ByteInput): string {
  let bytes = trimAscii(toBytes(input));
  const open = bytes.lastIndexOf(0x3c);
  if (open >= 0) {
    const close = bytes.indexOf(0x3e, open + 1);
    if (close < 0) throw new CanonError("EMAIL_UNREADABLE", "unterminated address");
    bytes = bytes.subarray(open + 1, close);
  }
  const lowered = Uint8Array.from(bytes, lowerAscii);
  if (lowered.some((byte) => byte < 0x21 || byte > 0x7e))
    throw new CanonError("EMAIL_UNREADABLE", "address bytes");
  const text = bytesToText(lowered);
  const parts = text.split("@");
  const [local, domain] = parts;
  if (
    parts.length !== 2 ||
    !local ||
    !domain ||
    local.length > 64 ||
    domain.length > 253 ||
    text.length > 254
  )
    throw new CanonError("EMAIL_UNREADABLE", "address shape");
  return text;
}

export interface MaskPolicy {
  prefix: number;
  suffix: number;
}

/** @see `maskHint`; values are FIXTURE-PENDING. */
export const MASK_POLICY: Record<ProviderName, MaskPolicy> = {
  TICKETMASTER: { prefix: 1, suffix: 0 },
  AXS: { prefix: 1, suffix: 0 },
  DEMO: { prefix: 1, suffix: 0 },
};

export function maskHint(email: string, policy: MaskPolicy): string {
  const at = email.lastIndexOf("@");
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length <= policy.prefix + policy.suffix) return `${local}@${domain}`;
  const suffix = policy.suffix > 0 ? local.slice(local.length - policy.suffix) : "";
  return `${local.slice(0, policy.prefix)}*${suffix}@${domain}`;
}

/** Lowercase, trim, and collapse runs of `*`, bullet (U+2022), or middle dot (U+00B7) into one `*`. */
export function canonMaskedHint(input: ByteInput): string {
  const bytes = trimAscii(toBytes(input));
  const out: number[] = [];
  let inMask = false;
  for (let index = 0; index < bytes.length;) {
    const byte = bytes[index] ?? 0;
    const bullet = byte === 0xe2 && bytes[index + 1] === 0x80 && bytes[index + 2] === 0xa2;
    const dot = byte === 0xc2 && bytes[index + 1] === 0xb7;
    if (byte === 0x2a || bullet || dot) {
      if (!inMask) out.push(0x2a);
      inMask = true;
      index += bullet ? 3 : dot ? 2 : 1;
      continue;
    }
    inMask = false;
    out.push(lowerAscii(byte));
    index += 1;
  }
  return bytesToText(Uint8Array.from(out));
}

/** First token of `canonText`, or an empty string when the name is blank. */
export function nameHint(input: ByteInput): string {
  const first = splitTokens(canonText(input))[0];
  return first ? tokenText(first) : "";
}

function keccakBytes(bytes: Uint8Array): Hex32 {
  return asHex32(keccak256(bytes));
}

/** `keccak256` of a UTF-8 string. */
export function keccakText(text: string): Hex32 {
  return keccakBytes(encoder.encode(text));
}

export function eventKeyPreimage(
  provider: ProviderName,
  eventName: string,
  eventDate: string,
): string {
  return `${provider}|${eventName}|${eventDate}`;
}

export interface CanonSeat {
  section: string;
  row: string;
  seat: string;
}

export function seatPreimage(
  provider: ProviderName,
  eventName: string,
  eventDate: string,
  seat: CanonSeat,
): string {
  return `${eventKeyPreimage(provider, eventName, eventDate)}|${seat.section}|${seat.row}|${seat.seat}`;
}

export function eventKeyHash(provider: ProviderName, eventName: string, eventDate: string): Hex32 {
  return keccakBytes(encoder.encode(eventKeyPreimage(provider, eventName, eventDate)));
}

export function seatHash(
  provider: ProviderName,
  eventName: string,
  eventDate: string,
  seat: CanonSeat,
): Hex32 {
  return keccakBytes(encoder.encode(seatPreimage(provider, eventName, eventDate, seat)));
}

export function buyerEmailHash(email: ByteInput): Hex32 {
  return keccakBytes(encoder.encode(normEmail(email)));
}

/** Server side: hash of the mask the provider will show for this buyer address. */
export function recipientHintHash(buyerEmail: ByteInput, provider: ProviderName): Hex32 {
  return keccakBytes(encoder.encode(maskHint(normEmail(buyerEmail), MASK_POLICY[provider])));
}

/** Email side: hash of the masked recipient printed in the provider email. */
export function recipientHintHashFromMasked(masked: ByteInput): Hex32 {
  return keccakBytes(encoder.encode(canonMaskedHint(masked)));
}

/** Zero hash when the name is blank, so contracts treat the hint as absent. */
export function nameHintHash(raw: ByteInput): Hex32 {
  const hint = nameHint(raw);
  return hint === "" ? ZERO_HASH : keccakBytes(encoder.encode(hint));
}

export const EMAIL_NULLIFIER_PREFIX = "PassVouch.EmailNullifier.v1|";

/** Attested and simulated verifiers: nullifier of the allowlisted-domain RSA signature bytes. */
export function emailNullifier(rsaSignature: Uint8Array): Hex32 {
  return keccakBytes(concatBytes(EMAIL_NULLIFIER_PREFIX, rsaSignature));
}

export interface CanonicalTicketInput {
  eventName: ByteInput;
  eventDate: ByteInput;
  section: ByteInput;
  row: ByteInput;
  seat: ByteInput;
}

export interface CanonicalTicket {
  eventNameCanonical: string;
  eventDate: string;
  eventDay: number;
  section: string;
  row: string;
  seat: string;
}

/** Applies §5.2 to one ticket's raw fields. Throws `CanonError`. */
export function canonicalizeTicket(input: CanonicalTicketInput): CanonicalTicket {
  const date = canonDate(input.eventDate);
  return {
    eventNameCanonical: bytesToText(canonEventName(input.eventName)),
    eventDate: date.iso,
    eventDay: date.day,
    section: bytesToText(canonSeatField(input.section, "section")),
    row: bytesToText(canonSeatField(input.row, "row")),
    seat: bytesToText(canonSeatField(input.seat, "seat")),
  };
}
