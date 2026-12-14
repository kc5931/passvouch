import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  asHex32,
  bytesToText,
  canonDate,
  canonEventName,
  canonMaskedHint,
  canonSeatField,
  canonText,
  eventKeyHash,
  expandSeats,
  keccakText,
  maskHint,
  nameHint,
  nameHintHash,
  normEmail,
  recipientHintHashFromMasked,
  seatHash,
  type Hex,
} from "./canonical";
import {
  acceptNullifier,
  buyerEmailCommitment,
  computeDealId,
  listingNullifier,
  refFromDealId,
} from "./commitments";

const HexString = z
  .string()
  .regex(/^0x[0-9a-f]*$/i)
  .transform((value): Hex => (value.startsWith("0x") ? `0x${value.slice(2)}` : `0x${value}`));

const CanonicalVectorFile = z.object({
  canonText: z.array(
    z.object({ id: z.string(), input: z.string(), reject: z.boolean(), output: z.string() }),
  ),
  canonSeatField: z.array(
    z.object({
      id: z.string(),
      field: z.enum(["section", "row", "seat"]),
      input: z.string(),
      reject: z.boolean(),
      output: z.string(),
    }),
  ),
  expandSeats: z.array(
    z.object({
      id: z.string(),
      input: z.string(),
      reject: z.boolean(),
      output: z.array(z.string()),
    }),
  ),
  canonDate: z.array(
    z.object({
      id: z.string(),
      input: z.string(),
      reject: z.boolean(),
      iso: z.string(),
      day: z.number(),
    }),
  ),
  normEmail: z.array(
    z.object({ id: z.string(), input: z.string(), reject: z.boolean(), output: z.string() }),
  ),
  maskHint: z.array(
    z.object({
      id: z.string(),
      email: z.string(),
      prefix: z.number(),
      suffix: z.number(),
      output: z.string(),
    }),
  ),
  canonMaskedHint: z.array(z.object({ id: z.string(), input: z.string(), output: z.string() })),
  nameHint: z.array(z.object({ id: z.string(), input: z.string(), output: z.string() })),
  hashes: z.array(
    z.object({
      id: z.string(),
      provider: z.enum(["TICKETMASTER", "AXS", "DEMO"]),
      eventName: z.string(),
      eventDate: z.string(),
      section: z.string(),
      row: z.string(),
      seat: z.string(),
      eventKeyHash: z.string(),
      seatHash: z.string(),
    }),
  ),
  emailHashes: z.array(
    z.object({ id: z.string(), raw: z.string(), normalized: z.string(), emailHash: z.string() }),
  ),
  maskedHashes: z.array(
    z.object({
      id: z.string(),
      raw: z.string(),
      canonical: z.string(),
      recipientHintHash: z.string(),
    }),
  ),
  nameHashes: z.array(
    z.object({ id: z.string(), raw: z.string(), canonical: z.string(), nameHintHash: z.string() }),
  ),
  derived: z.object({
    chainId: z.number(),
    escrow: HexString,
    seller: HexString,
    ref: HexString,
    refText: z.string(),
    seatHash: HexString,
    ownerEmailHash: HexString,
    buyerEmailHash: HexString,
    emailNullifier: HexString,
    dealId: HexString,
    listingNullifier: HexString,
    acceptNullifier: HexString,
    buyerEmailCommitment: HexString,
  }),
});

function checkVector<T>(label: string, reject: boolean, expected: T, run: () => T): string | null {
  try {
    const actual = run();
    if (reject) return `${label}: expected reject, got ${JSON.stringify(actual)}`;
    if (JSON.stringify(actual) !== JSON.stringify(expected))
      return `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`;
    return null;
  } catch (error) {
    return reject ? null : `${label}: unexpected error ${String(error)}`;
  }
}

describe("canonical.json parity (Stage 2A Solidity vectors)", () => {
  const path = join(import.meta.dirname, "../../contracts/test/vectors/canonical.json");
  const data = CanonicalVectorFile.parse(JSON.parse(readFileSync(path, "utf8")));

  it("matches every canonText, canonSeatField, expandSeats, canonDate, and normEmail vector", () => {
    const failures = [
      ...data.canonText.map((v) =>
        checkVector(`canonText:${v.id}`, v.reject, v.output, () =>
          bytesToText(v.reject ? canonEventName(v.input) : canonText(v.input)),
        ),
      ),
      ...data.canonSeatField.map((v) =>
        checkVector(`seat:${v.id}`, v.reject, v.output, () =>
          bytesToText(canonSeatField(v.input, v.field)),
        ),
      ),
      ...data.expandSeats.map((v) =>
        checkVector(`expand:${v.id}`, v.reject, v.output, () => expandSeats(v.input)),
      ),
      ...data.canonDate.map((v) =>
        checkVector(`date:${v.id}`, v.reject, { iso: v.iso, day: v.day }, () => canonDate(v.input)),
      ),
      ...data.normEmail.map((v) =>
        checkVector(`email:${v.id}`, v.reject, v.output, () => normEmail(v.input)),
      ),
    ].filter((item) => item !== null);
    expect(failures).toEqual([]);
  });

  it("matches every hint and keccak256 commitment vector", () => {
    for (const v of data.maskHint)
      expect(maskHint(v.email, { prefix: v.prefix, suffix: v.suffix })).toBe(v.output);
    for (const v of data.canonMaskedHint) expect(canonMaskedHint(v.input)).toBe(v.output);
    for (const v of data.nameHint) expect(nameHint(v.input)).toBe(v.output);
    for (const v of data.hashes) {
      const event = bytesToText(canonEventName(v.eventName));
      const date = canonDate(v.eventDate).iso;
      const seat = {
        section: bytesToText(canonSeatField(v.section, "section")),
        row: bytesToText(canonSeatField(v.row, "row")),
        seat: bytesToText(canonSeatField(v.seat, "seat")),
      };
      expect(eventKeyHash(v.provider, event, date)).toBe(v.eventKeyHash);
      expect(seatHash(v.provider, event, date, seat)).toBe(v.seatHash);
    }
    for (const v of data.emailHashes) expect(keccakText(normEmail(v.raw))).toBe(v.emailHash);
    for (const v of data.maskedHashes)
      expect(recipientHintHashFromMasked(v.raw)).toBe(v.recipientHintHash);
    for (const v of data.nameHashes) expect(nameHintHash(v.raw)).toBe(v.nameHintHash);

    const scope = { chainId: data.derived.chainId, escrowAddress: data.derived.escrow };
    const dealId = asHex32(data.derived.dealId);
    expect(refFromDealId(data.derived.refText)).toBe(data.derived.ref);
    expect(computeDealId(scope, data.derived.seller, asHex32(data.derived.ref))).toBe(dealId);
    expect(
      listingNullifier(scope, asHex32(data.derived.seatHash), asHex32(data.derived.ownerEmailHash)),
    ).toBe(data.derived.listingNullifier);
    expect(acceptNullifier(scope, asHex32(data.derived.emailNullifier))).toBe(
      data.derived.acceptNullifier,
    );
    expect(buyerEmailCommitment(scope, dealId, asHex32(data.derived.buyerEmailHash))).toBe(
      data.derived.buyerEmailCommitment,
    );
  });
});
