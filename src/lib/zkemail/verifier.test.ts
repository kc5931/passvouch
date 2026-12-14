import { keccak256, toBytes } from "viem";
import { beforeAll, describe, expect, it } from "vitest";

import { buildFixtureSet } from "./fixtures";
import type { FixtureSet } from "./fixtures";
import { compareSeats, computeBuyerEmailHash, computeSeatHash } from "./parsers";
import { verifyBuyerDispute, verifyListingReceipt, verifySellerClaim } from "./verifier";

let fixtures: FixtureSet;

beforeAll(async () => {
  fixtures = await buildFixtureSet();
});

function context() {
  return { resolver: fixtures.resolver };
}

function claimExpectations() {
  return {
    eventKey: fixtures.scenario.ticketmasterEventKey,
    lockedAtIso: fixtures.scenario.lockedAtIso,
  };
}

function disputeExpectations() {
  return { ...claimExpectations(), buyerEmail: fixtures.scenario.buyerEmail };
}

describe("fixture case 1: Ticketmaster order receipt", () => {
  it("verifies DKIM and extracts event, seat and order", async () => {
    const result = await verifyListingReceipt(fixtures.emls.ticketmasterReceipt, context());
    expect(result).toMatchObject({
      ok: true,
      dkimDomain: "ticketmaster.com",
      dkimSelector: "tm2026",
    });
    if (!result.ok) return;
    expect(result.email).toMatchObject({
      provider: "ticketmaster",
      orderId: "41-12345/NCA",
      event: {
        name: "Zach Bryan: The Quittin Time Tour",
        startsAtLocal: "2026-06-20T19:30",
        venue: "Oracle Park, San Francisco, CA",
      },
      seat: fixtures.scenario.agreedSeat,
    });
  });

  it("produces deterministic hashes with an independently derivable preimage", async () => {
    const first = await verifyListingReceipt(fixtures.emls.ticketmasterReceipt, context());
    const second = await verifyListingReceipt(fixtures.emls.ticketmasterReceipt, context());
    if (!first.ok || !second.ok) throw new Error("expected both verifications to pass");
    expect(first.hashes).toEqual(second.hashes);
    const seatPreimage = `passvouch.seat.v1|ticketmaster|${fixtures.scenario.ticketmasterEventKey}|112|14|7`;
    expect(first.hashes.seatHash).toBe(keccak256(toBytes(seatPreimage)));
    const nullifierPreimage = `passvouch.listing.v1|ticketmaster|41-12345/NCA|${first.hashes.seatHash}`;
    expect(first.hashes.listingNullifier).toBe(keccak256(toBytes(nullifierPreimage)));
    expect(first.hashes.listingNullifier).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("rejects a receipt for a different event than the listing expects", async () => {
    const result = await verifyListingReceipt(fixtures.emls.ticketmasterReceipt, context(), {
      eventKey: fixtures.scenario.axsEventKey,
    });
    expect(result).toMatchObject({ ok: false, stage: "policy", reason: "event-mismatch" });
  });
});

describe("fixture case 2: AXS order receipt", () => {
  it("verifies and extracts the AXS layout", async () => {
    const result = await verifyListingReceipt(fixtures.emls.axsReceipt, context());
    expect(result).toMatchObject({ ok: true, dkimDomain: "axs.com" });
    if (!result.ok) return;
    expect(result.email).toMatchObject({
      provider: "axs",
      orderId: "AXS-7765120934",
      event: { name: "Phoebe Bridgers", startsAtLocal: "2026-08-14T20:00" },
      seat: { section: "14", row: "22", seat: "5" },
    });
  });

  it("gives different nullifiers to different providers and orders", async () => {
    const tm = await verifyListingReceipt(fixtures.emls.ticketmasterReceipt, context());
    const axs = await verifyListingReceipt(fixtures.emls.axsReceipt, context());
    if (!tm.ok || !axs.ok) throw new Error("expected both verifications to pass");
    expect(tm.hashes.listingNullifier).not.toBe(axs.hashes.listingNullifier);
    expect(tm.hashes.seatHash).not.toBe(axs.hashes.seatHash);
  });
});

describe("fixture case 3: seller Transfer Accepted (anti-ghosting claim)", () => {
  it("verifies a post-lock acceptance and yields an accept nullifier", async () => {
    const result = await verifySellerClaim(
      fixtures.emls.sellerTransferAccepted,
      context(),
      claimExpectations(),
    );
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.email).toMatchObject({
      provider: "ticketmaster",
      maskedRecipient: "f***@e***.com",
      acceptedAtIso: "2026-05-03T14:05:00Z",
    });
    expect(result.hashes.acceptNullifier).toMatch(/^0x[0-9a-f]{64}$/);
    const again = await verifySellerClaim(
      fixtures.emls.sellerTransferAccepted,
      context(),
      claimExpectations(),
    );
    expect(again.ok && again.hashes).toEqual(result.hashes);
  });

  it("rejects an acceptance that predates the escrow lock", async () => {
    const result = await verifySellerClaim(fixtures.emls.sellerTransferAccepted, context(), {
      ...claimExpectations(),
      lockedAtIso: "2026-05-04T00:00:00Z",
    });
    expect(result).toMatchObject({ ok: false, stage: "policy", reason: "accepted-before-lock" });
  });

  it("rejects an acceptance for another event", async () => {
    const result = await verifySellerClaim(fixtures.emls.sellerTransferAccepted, context(), {
      ...claimExpectations(),
      eventKey: fixtures.scenario.axsEventKey,
    });
    expect(result).toMatchObject({ ok: false, stage: "policy", reason: "event-mismatch" });
  });

  it("refuses to treat a receipt or buyer email as a seller claim", async () => {
    const receipt = await verifySellerClaim(
      fixtures.emls.ticketmasterReceipt,
      context(),
      claimExpectations(),
    );
    const buyer = await verifySellerClaim(
      fixtures.emls.buyerTransferAcceptedMatching,
      context(),
      claimExpectations(),
    );
    expect(receipt).toMatchObject({ ok: false, stage: "parse", reason: "wrong-email-kind" });
    expect(buyer).toMatchObject({ ok: false, stage: "parse", reason: "wrong-email-kind" });
  });
});

describe("fixture cases 4 and 5: buyer Transfer Accepted dispute proofs", () => {
  it("matching seat: verifies and shows no seller fraud", async () => {
    const result = await verifyBuyerDispute(
      fixtures.emls.buyerTransferAcceptedMatching,
      context(),
      disputeExpectations(),
    );
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.email).toMatchObject({
      buyerEmail: "fan.buyer@example.com",
      acceptedAtIso: "2026-05-03T14:01:12Z",
      seat: fixtures.scenario.agreedSeat,
    });
    expect(compareSeats(fixtures.scenario.agreedSeat, result.email.seat)).toEqual({
      sellerFraud: false,
      differences: [],
    });
    expect(result.hashes.buyerEmailHash).toBe(computeBuyerEmailHash("  FAN.buyer@example.COM "));
  });

  it("wrong seat: proves the delivered seat differs from the agreed seat", async () => {
    const result = await verifyBuyerDispute(
      fixtures.emls.buyerTransferAcceptedWrongSeat,
      context(),
      disputeExpectations(),
    );
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.email.seat).toEqual(fixtures.scenario.wrongSeat);
    expect(compareSeats(fixtures.scenario.agreedSeat, result.email.seat)).toEqual({
      sellerFraud: true,
      differences: ["section", "row"],
    });
    const agreedHash = computeSeatHash(
      "ticketmaster",
      result.email.event,
      fixtures.scenario.agreedSeat,
    );
    expect(result.hashes.seatHash).not.toBe(agreedHash);
  });

  it("gives each acceptance email its own accept nullifier", async () => {
    const matching = await verifyBuyerDispute(
      fixtures.emls.buyerTransferAcceptedMatching,
      context(),
      disputeExpectations(),
    );
    const wrong = await verifyBuyerDispute(
      fixtures.emls.buyerTransferAcceptedWrongSeat,
      context(),
      disputeExpectations(),
    );
    if (!matching.ok || !wrong.ok) throw new Error("expected both verifications to pass");
    expect(matching.hashes.acceptNullifier).not.toBe(wrong.hashes.acceptNullifier);
  });

  it("rejects a dispute proof signed for a different buyer email", async () => {
    const result = await verifyBuyerDispute(
      fixtures.emls.buyerTransferAcceptedMatching,
      context(),
      {
        ...disputeExpectations(),
        buyerEmail: "someone.else@example.com",
      },
    );
    expect(result).toMatchObject({ ok: false, stage: "policy", reason: "buyer-email-mismatch" });
  });
});

describe("fixture case 6: tampered body", () => {
  it("fails DKIM on the body hash", async () => {
    const result = await verifySellerClaim(fixtures.emls.tamperedBody, context(), {
      eventKey: fixtures.scenario.ticketmasterEventKey,
      lockedAtIso: fixtures.scenario.lockedAtIso,
    });
    expect(result).toMatchObject({ ok: false, stage: "dkim", reason: "body-hash-mismatch" });
  });
});
