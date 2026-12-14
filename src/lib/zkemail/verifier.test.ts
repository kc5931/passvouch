import { keccak256, toBytes } from "viem";
import { beforeAll, describe, expect, it } from "vitest";

import { buyerEmailHash, nameHintHash, recipientHintHash } from "../../shared/canonical";
import { buildFixtureSet } from "./fixtures";
import type { FixtureSet } from "./fixtures";
import { verifyEmail } from "./verifier";

let fixtures: FixtureSet;

beforeAll(async () => {
  fixtures = await buildFixtureSet();
});

function real() {
  return { resolver: fixtures.resolver, allowDemo: false };
}

const SEAT_PREIMAGE = "TICKETMASTER|ZACH BRYAN THE QUITTIN TIME TOUR|2026-06-20|112|14|7";

describe("Ticketmaster order receipt (listing_receipt)", () => {
  it("verifies DKIM and extracts canonical event, seat, owner and name hint", async () => {
    const result = await verifyEmail(fixtures.emls.ticketmasterReceipt, real(), "listing_receipt");
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    const { email } = result;
    expect(email).toMatchObject({
      kind: "listing_receipt",
      provider: "ticketmaster",
      dkimDomain: "ticketmaster.com",
      dkimSelector: "tm2026",
      eventNameDisplay: "Zach Bryan: The Quittin Time Tour",
      eventNameCanonical: "ZACH BRYAN THE QUITTIN TIME TOUR",
      eventDate: "2026-06-20",
      venueDisplay: "Oracle Park, San Francisco, CA",
      emailTimestamp: fixtures.scenario.signedAtSeconds,
    });
    expect(email.tickets).toHaveLength(1);
    expect(email.tickets[0]).toMatchObject({ index: 0, section: "112", row: "14", seat: "7" });
    expect(email.tickets[0]?.seatHash).toBe(keccak256(toBytes(SEAT_PREIMAGE)));
    expect(email.toEmailHash).toBe(buyerEmailHash("seller@example.com"));
    expect(email.nameHintHash).toBe(nameHintHash("Pat"));
    expect(email.recipientHintHash).toBeNull();
    expect(email.eventKeyHash).toBe(
      keccak256(toBytes("TICKETMASTER|ZACH BRYAN THE QUITTIN TIME TOUR|2026-06-20")),
    );
  });

  it("is deterministic and binds the nullifier to the RSA signature", async () => {
    const first = await verifyEmail(fixtures.emls.ticketmasterReceipt, real());
    const second = await verifyEmail(fixtures.emls.ticketmasterReceipt, real());
    const other = await verifyEmail(fixtures.emls.sellerTransferAccepted, real());
    if (!first.ok || !second.ok || !other.ok) throw new Error("expected verification to pass");
    expect(first.email).toEqual(second.email);
    expect(first.email.emailNullifier).not.toBe(other.email.emailNullifier);
  });

  it("reports a kind mismatch with expected and detected kinds", async () => {
    const result = await verifyEmail(
      fixtures.emls.ticketmasterReceipt,
      real(),
      "seller_transfer_accepted",
    );
    expect(result).toMatchObject({
      ok: false,
      stage: "parse",
      reason: "wrong-email-kind",
      expected: "seller_transfer_accepted",
      detected: "listing_receipt",
    });
  });
});

describe("AXS order receipt", () => {
  it("verifies and keeps providers apart in every hash", async () => {
    const axs = await verifyEmail(fixtures.emls.axsReceipt, real(), "listing_receipt");
    const tm = await verifyEmail(fixtures.emls.ticketmasterReceipt, real());
    if (!axs.ok || !tm.ok) throw new Error("expected verification to pass");
    expect(axs.email).toMatchObject({
      provider: "axs",
      eventNameCanonical: "PHOEBE BRIDGERS",
      eventDate: "2026-08-14",
    });
    expect(axs.email.tickets[0]).toMatchObject({ section: "14", row: "22", seat: "5" });
    expect(axs.email.tickets[0]?.seatHash).not.toBe(tm.email.tickets[0]?.seatHash);
    expect(axs.email.eventKeyHash).not.toBe(tm.email.eventKeyHash);
  });
});

describe("demo-mail.passvouch.app sender", () => {
  it("is accepted only when the demo provider is enabled", async () => {
    const allowed = await verifyEmail(fixtures.emls.demoReceipt, { ...real(), allowDemo: true });
    expect(allowed).toMatchObject({ ok: true, email: { provider: "demo", providerName: "DEMO" } });
    expect(await verifyEmail(fixtures.emls.demoReceipt, real())).toMatchObject({
      ok: false,
      stage: "dkim",
      reason: "domain-not-allowed",
    });
  });
});

describe("seller Transfer Accepted (anti-ghosting claim)", () => {
  it("extracts the masked recipient hint matching the server-side mask", async () => {
    const result = await verifyEmail(
      fixtures.emls.sellerTransferAccepted,
      real(),
      "seller_transfer_accepted",
    );
    if (!result.ok) throw new Error(`expected pass, got ${JSON.stringify(result)}`);
    expect(result.email.recipientHintHash).toBe(
      recipientHintHash(fixtures.scenario.buyer, "TICKETMASTER"),
    );
    expect(result.email.tickets).toEqual([]);
  });

  it("refuses to treat a receipt or buyer email as a seller claim", async () => {
    const results = await Promise.all(
      [fixtures.emls.ticketmasterReceipt, fixtures.emls.buyerTransferAcceptedMatching].map((eml) =>
        verifyEmail(eml, real(), "seller_transfer_accepted"),
      ),
    );
    for (const result of results)
      expect(result).toMatchObject({ ok: false, stage: "parse", reason: "wrong-email-kind" });
  });
});

describe("buyer Transfer Accepted (dispute proof)", () => {
  it("matching seat: same seat hash as the listing", async () => {
    const listing = await verifyEmail(fixtures.emls.ticketmasterReceipt, real());
    const buyer = await verifyEmail(
      fixtures.emls.buyerTransferAcceptedMatching,
      real(),
      "buyer_transfer_accepted",
    );
    if (!listing.ok || !buyer.ok) throw new Error("expected verification to pass");
    expect(buyer.email.tickets[0]?.seatHash).toBe(listing.email.tickets[0]?.seatHash);
    expect(buyer.email.toEmailHash).toBe(buyerEmailHash(fixtures.scenario.buyer));
    expect(buyer.email.nameHintHash).toBe(nameHintHash("Pat"));
  });

  it("wrong seat: proves a different seat hash, each email with its own nullifier", async () => {
    const listing = await verifyEmail(fixtures.emls.ticketmasterReceipt, real());
    const wrong = await verifyEmail(fixtures.emls.buyerTransferAcceptedWrongSeat, real());
    const matching = await verifyEmail(fixtures.emls.buyerTransferAcceptedMatching, real());
    if (!listing.ok || !wrong.ok || !matching.ok) throw new Error("expected verification to pass");
    expect(wrong.email.tickets[0]).toMatchObject({ section: "214", row: "3", seat: "7" });
    expect(wrong.email.tickets[0]?.seatHash).not.toBe(listing.email.tickets[0]?.seatHash);
    expect(wrong.email.emailNullifier).not.toBe(matching.email.emailNullifier);
  });
});

describe("tampered email", () => {
  it("fails DKIM on the body hash", async () => {
    expect(await verifyEmail(fixtures.emls.tamperedBody, real())).toMatchObject({
      ok: false,
      stage: "dkim",
      reason: "body-hash-mismatch",
    });
  });
});
