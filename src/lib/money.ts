import { MAX_PRICE_CENTS, MIN_PRICE_CENTS } from "~/shared/deal-status";

/**
 * `$320`, `$316.80`, `$1,234.50`. Drops a trailing `.00` and keeps two digits for any nonzero
 * cents.
 */
export function formatDollars(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const whole = Math.floor(absolute / 100)
    .toString()
    .replaceAll(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = absolute % 100;
  if (fraction === 0) return `${sign}$${whole}`;
  return `${sign}$${whole}.${String(fraction).padStart(2, "0")}`;
}

export type PriceParse =
  | { kind: "empty" }
  | { kind: "partial" }
  | { kind: "invalid"; reason: "format" | "range" }
  | { kind: "ok"; cents: number };

const PRICE_PATTERN = /^(\d{1,7})(?:\.(\d{0,2}))?$/;

/** Whole dollars plus at most two fractional digits, parsed without floating point math. */
export function parsePriceInput(raw: string): PriceParse {
  const text = raw.trim().replace(/^\$/, "").replaceAll(",", "");
  if (text === "") return { kind: "empty" };
  if (text === "." || /^\d+\.$/.test(text)) return { kind: "partial" };
  const match = PRICE_PATTERN.exec(text);
  if (!match) return { kind: "invalid", reason: "format" };
  const [, dollars = "0", fraction = ""] = match;
  const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents < MIN_PRICE_CENTS || cents > MAX_PRICE_CENTS)
    return { kind: "invalid", reason: "range" };
  return { kind: "ok", cents };
}

export function centsToInput(cents: number): string {
  const fraction = cents % 100;
  const whole = Math.floor(cents / 100);
  return fraction === 0 ? String(whole) : `${whole}.${String(fraction).padStart(2, "0")}`;
}

export const PRICE_RANGE_COPY = "Enter a price from $1 to $10,000.";
