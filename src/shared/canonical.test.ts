import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { keccak256, toBytes as viemToBytes } from "viem";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  CanonError,
  bytesToText,
  canonDate,
  canonMaskedHint,
  canonSeatField,
  canonText,
  expandSeats,
  maskHint,
  nameHint,
  normEmail,
  seatHash,
  seatPreimage,
} from "./canonical";
import { computeFeeCents, computeSavingsCents, formatCents } from "./deal-status";

const text = (input: Uint8Array | string) => bytesToText(canonText(input));

describe("§5.5 canonText vectors", () => {
  it("canonicalizes separators, apostrophes, entities and case", () => {
    expect(text("Taylor Swift | The Eras Tour")).toBe("TAYLOR SWIFT THE ERAS TOUR");
    expect(text("Guns N&#39; Roses")).toBe("GUNS N ROSES");
    expect(text("Rock &amp;  Roll Hall")).toBe("ROCK ROLL HALL");
  });

  it("keeps non-ASCII bytes verbatim without Unicode case folding", () => {
    expect([...canonText("Beyoncé – Renaissance™")]).toEqual([
      ...new TextEncoder().encode("BEYONCé RENAISSANCE"),
    ]);
    expect(text("Beyoncé – Renaissance™")).toBe("BEYONCé RENAISSANCE");
  });

  it("handles every documented entity and punctuation byte sequence", () => {
    expect(text("A&NBSP;B&#xA0;C&lt;D&gt;E&quot;F")).toBe("A B C D E F");
    expect(text("it’s ‘ok’ &rsquo;x&#8217;")).toBe("ITS OK X");
    expect(text("a·b•c…d®e©f™g‐h―i")).toBe("A B C D E F G H I");
  });
});

const field = (value: string, kind: "section" | "row" | "seat") =>
  bytesToText(canonSeatField(value, kind));

describe("§5.5 canonSeatField vectors", () => {
  it("strips prefixes and leading zeros", () => {
    expect(field("Sec 112", "section")).toBe("112");
    expect(field("Row 05", "row")).toBe("5");
    expect(field("FLR A", "section")).toBe("FLR A");
    expect(field("Seats 007", "seat")).toBe("7");
    expect(field("000", "seat")).toBe("0");
  });

  it("rejects general admission and empty fields", () => {
    expect(() => canonSeatField("General Admission", "section")).toThrow(CanonError);
    expect(() => canonSeatField("GA", "section")).toThrow(CanonError);
    expect(() => canonSeatField("Row", "row")).toThrow(CanonError);
  });
});

describe("§5.5 expandSeats, canonDate, emails and hints", () => {
  it("expands ranges and lists", () => {
    expect(expandSeats("Seats 5-7")).toEqual(["5", "6", "7"]);
    expect(expandSeats("5 – 6")).toEqual(["5", "6"]);
    expect(expandSeats("1, 2 & 03")).toEqual(["1", "2", "3"]);
    expect(() => expandSeats("1-20")).toThrow(CanonError);
  });

  it("parses the three documented date shapes to day 20617", () => {
    for (const raw of [
      "Sat • Jun 13, 2026 • 7:00 PM",
      "Saturday, 13 June 2026",
      "2026-06-13T19:00:00-04:00",
    ])
      expect(canonDate(raw)).toEqual({ iso: "2026-06-13", day: 20_617 });
  });

  it("rejects a date without a year and impossible calendar dates", () => {
    expect(() => canonDate("Jun 13")).toThrow(CanonError);
    expect(() => canonDate("2026-02-30")).toThrow(CanonError);
    expect(() => canonDate("MAYBE 13 2026")).toThrow(CanonError);
  });

  it("normalizes emails and masks hints", () => {
    expect(normEmail(" Jane Doe <Jane.Doe+TM@Gmail.COM> ")).toBe("jane.doe+tm@gmail.com");
    expect(maskHint("jane.doe+tm@gmail.com", { prefix: 1, suffix: 0 })).toBe("j*@gmail.com");
    expect(maskHint("a@x.com", { prefix: 1, suffix: 0 })).toBe("a@x.com");
    expect(canonMaskedHint("J*******@Gmail.com")).toBe("j*@gmail.com");
    expect(canonMaskedHint("J•••@Gmail.com")).toBe("j*@gmail.com");
    expect(nameHint("Kapui C.")).toBe("KAPUI");
    expect(() => normEmail("no-at-sign")).toThrow(CanonError);
  });

  it("builds the frozen seatHash preimage and hashes it with keccak256", () => {
    const seat = { section: "112", row: "5", seat: "7" };
    const preimage = "TICKETMASTER|TAYLOR SWIFT THE ERAS TOUR|2026-06-13|112|5|7";
    expect(seatPreimage("TICKETMASTER", "TAYLOR SWIFT THE ERAS TOUR", "2026-06-13", seat)).toBe(
      preimage,
    );
    expect(seatHash("TICKETMASTER", "TAYLOR SWIFT THE ERAS TOUR", "2026-06-13", seat)).toBe(
      keccak256(viemToBytes(preimage)),
    );
  });
});

const VectorFile = z.object({
  vectors: z.array(
    z.object({
      fn: z.string(),
      input: z.string(),
      output: z.string().optional(),
      reject: z.boolean().optional(),
    }),
  ),
});

type Vector = z.infer<typeof VectorFile>["vectors"][number];

function runVector(vector: Vector): { threw: true } | { threw: false; value: string | undefined } {
  try {
    if (vector.fn === "canonText") return { threw: false, value: text(vector.input) };
    if (vector.fn === "canonDate") return { threw: false, value: canonDate(vector.input).iso };
    if (vector.fn === "normEmail") return { threw: false, value: normEmail(vector.input) };
    if (vector.fn === "canonMaskedHint")
      return { threw: false, value: canonMaskedHint(vector.input) };
    if (vector.fn === "nameHint") return { threw: false, value: nameHint(vector.input) };
    return { threw: false, value: undefined };
  } catch {
    return { threw: true };
  }
}

describe("canonical.json parity (Stage 2A vectors)", () => {
  const path = join(import.meta.dirname, "../../contracts/test/vectors/canonical.json");

  it.skipIf(!existsSync(path))("matches every vector Stage 2A recorded", () => {
    const parsed = VectorFile.parse(JSON.parse(readFileSync(path, "utf8")));
    const failures: string[] = [];
    for (const vector of parsed.vectors) {
      const outcome = runVector(vector);
      if (vector.reject && outcome.threw) continue;
      if (!vector.reject && !outcome.threw && outcome.value === vector.output) continue;
      failures.push(`${vector.fn}(${vector.input})`);
    }
    expect(failures).toEqual([]);
  });
});

describe("fee math (§1.6)", () => {
  it("floors the 1% fee to whole cents and mirrors the comparison estimate", () => {
    expect(computeFeeCents(10_000)).toBe(100);
    expect(computeFeeCents(199)).toBe(1);
    expect(computeFeeCents(99)).toBe(0);
    expect(computeSavingsCents(10_000)).toBe(3000 - 100);
    expect(formatCents(123_450)).toBe("$1,234.50");
  });
});
