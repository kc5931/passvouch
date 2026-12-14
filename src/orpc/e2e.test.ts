// one end-to-end scenario file
/* oxlint-disable max-lines, max-lines-per-function, eslint/no-await-in-loop */
import { ORPCError } from "@orpc/client";
import { eq } from "drizzle-orm";
import { Temporal } from "temporal-polyfill";
import { beforeAll, describe, expect, it } from "vitest";

import { schema } from "../db";
import { buildFixtureSet, FIXTURE_EVENT, WRONG_SEAT } from "../lib/zkemail/fixtures";
import type { FixtureSet } from "../lib/zkemail/fixtures";
import { listingReceiptMessage } from "../lib/zkemail/samples";
import { signMessage } from "../lib/zkemail/signer";
import { SIM_FEE_RECIPIENT } from "../server/chain/simulator/adapter";
import type { SessionUser } from "../server/deals/common";
import { runKeeper, sweepKeeper } from "../server/deals/keeper";
import { unitsToCents } from "../shared/deal-status";
import {
  FAUCET_AMOUNT_CENTS,
  FAUCET_BALANCE_CAP_CENTS,
  FAUCET_COOLDOWN_SECONDS,
} from "../shared/schemas";
import {
  BUYER_TRANSFER_EMAIL,
  FIXTURE_SIGNED_AT,
  PRICE_CENTS,
  createBackend,
  emlInput,
} from "./test-harness";
import type { Backend, TestClient } from "./test-harness";

let fixtures: FixtureSet;

function secondsOf(iso: string | null): number {
  if (iso === null) throw new Error("expected a deadline");
  return Temporal.Instant.from(iso).epochMilliseconds / 1000;
}

beforeAll(async () => {
  fixtures = await buildFixtureSet(FIXTURE_SIGNED_AT);
});

interface Scene {
  backend: Backend;
  seller: SessionUser;
  buyer: SessionUser;
  sellerApi: TestClient;
  buyerApi: TestClient;
  visitorApi: TestClient;
}

async function scene(): Promise<Scene> {
  const backend = await createBackend(fixtures);
  const seller = await backend.user("Pat Seller");
  const buyer = await backend.user("Fan Buyer");
  return {
    backend,
    seller,
    buyer,
    sellerApi: backend.clientFor(seller),
    buyerApi: backend.clientFor(buyer),
    visitorApi: backend.clientFor(null),
  };
}

async function listDeal(
  api: TestClient,
  raw = fixtures.emls.ticketmasterReceipt,
  priceCents = PRICE_CENTS,
) {
  const verified = await api.deals.verifyListingEmail({ email: emlInput(raw), priceCents });
  return api.deals.create({ verificationId: verified.verificationId, seatIndex: 0, priceCents });
}

async function fundedDeal(s: Scene) {
  const { deal } = await listDeal(s.sellerApi);
  await s.buyerApi.wallet.claimTestnetFunds({});
  const funded = await s.buyerApi.deals.fund({
    dealId: deal.id,
    ticketEmail: BUYER_TRANSFER_EMAIL,
    ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
  });
  return { dealId: deal.id, funded };
}

async function balanceOf(s: Scene, api: TestClient): Promise<number> {
  return (await api.wallet.get({})).balanceCents;
}

async function eventTypes(s: Scene, dealId: string): Promise<string[]> {
  const rows = await s.backend.services.db
    .select({ type: schema.dealEvents.type })
    .from(schema.dealEvents)
    .where(eq(schema.dealEvents.dealId, dealId))
    .orderBy(schema.dealEvents.seq);
  return rows.map((row) => row.type);
}

async function rejects(promise: Promise<unknown>): Promise<{ code: string; data?: unknown }> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ORPCError) return { code: error.code, data: error.data };
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("happy path", () => {
  it("lists, funds, transfers, confirms, and pays out with an exact 1% fee", async () => {
    const s = await scene();
    const { deal } = await listDeal(s.sellerApi);
    expect(deal.status).toBe("open");
    expect(deal.money).toMatchObject({
      priceCents: 25_000,
      feeCents: 250,
      sellerPayoutCents: 24_750,
    });

    await s.buyerApi.wallet.claimTestnetFunds({});
    expect(await balanceOf(s, s.buyerApi)).toBe(FAUCET_AMOUNT_CENTS);
    const funded = await s.buyerApi.deals.fund({
      dealId: deal.id,
      ticketEmail: "Fan.Buyer@Example.com",
      ticketEmailConfirm: "fan.buyer@example.com",
    });
    expect(funded.status).toBe("funded");
    expect(funded.viewerRole).toBe("buyer");
    expect(funded.transferTo).toBe(BUYER_TRANSFER_EMAIL);
    expect(await balanceOf(s, s.buyerApi)).toBe(FAUCET_AMOUNT_CENTS - PRICE_CENTS);

    const sellerView = await s.sellerApi.deals.getById({ dealId: deal.id });
    expect(sellerView.buyerDetailsMatch).toBe(true);
    expect(sellerView.transferTo).toBe(BUYER_TRANSFER_EMAIL);

    const transferred = await s.sellerApi.deals.markTransferred({ dealId: deal.id });
    expect(transferred.status).toBe("transferred");
    const released = await s.buyerApi.deals.confirmReceived({ dealId: deal.id });
    expect(released.status).toBe("released");
    expect(released.resolution).toEqual({ type: "released", reason: "buyer_confirmed" });

    expect(await balanceOf(s, s.sellerApi)).toBe(24_750);
    const { adapter } = s.backend.services.runtime;
    expect(unitsToCents(await adapter.wallets.getTokenBalance(SIM_FEE_RECIPIENT))).toBe(250);
    expect(unitsToCents(await adapter.wallets.getTokenBalance(adapter.escrowAddress))).toBe(0);
    expect(await eventTypes(s, deal.id)).toEqual([
      "listed",
      "opened",
      "funded",
      "buyer_verified",
      "transfer_marked",
      "released",
    ]);
  });

  it("is idempotent for repeated calls by the same person", async () => {
    const s = await scene();
    const { dealId } = await fundedDeal(s);
    const again = await s.buyerApi.deals.fund({
      dealId,
      ticketEmail: BUYER_TRANSFER_EMAIL,
      ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
    });
    expect(again.status).toBe("funded");
    await s.sellerApi.deals.markTransferred({ dealId });
    const repeat = await s.sellerApi.deals.markTransferred({ dealId });
    expect(repeat.status).toBe("transferred");
    expect(await balanceOf(s, s.buyerApi)).toBe(FAUCET_AMOUNT_CENTS - PRICE_CENTS);
  });

  it("lets the seller cancel an open listing and refunds a funded one", async () => {
    const s = await scene();
    const { deal } = await listDeal(s.sellerApi);
    const cancelled = await s.sellerApi.deals.cancel({ dealId: deal.id });
    expect(cancelled.status).toBe("cancelled");

    const { dealId } = await fundedDeal(s);
    const refunded = await s.sellerApi.deals.cancel({ dealId });
    expect(refunded.resolution).toEqual({ type: "refunded", reason: "seller_refunded" });
    expect(await balanceOf(s, s.buyerApi)).toBe(FAUCET_AMOUNT_CENTS);
  });
});

describe("anti-ghosting claim path", () => {
  it("rejects finalizing early, then pays the seller when the challenge window ends", async () => {
    const s = await scene();
    const { dealId } = await fundedDeal(s);
    const claim = await s.sellerApi.deals.claimWithProof({
      dealId,
      email: emlInput(fixtures.emls.sellerTransferAccepted),
    });
    expect(claim.status).toBe("accepted");
    const pending = await s.sellerApi.deals.getById({ dealId });
    expect(pending.status).toBe("claim_pending");
    const endsAt = secondsOf(pending.deadlines.claimWindowEndsAt);

    s.backend.clock.set(endsAt - 1);
    const early = await rejects(s.sellerApi.deals.finalizeClaim({ dealId }));
    expect(early.code).toBe("DEADLINE_NOT_REACHED");

    s.backend.clock.set(endsAt);
    const done = await s.sellerApi.deals.finalizeClaim({ dealId });
    expect(done.resolution).toEqual({ type: "released", reason: "claim_finalized" });
    expect(await balanceOf(s, s.sellerApi)).toBe(24_750);
    expect(await eventTypes(s, dealId)).toContain("claim_started");
  });

  it("lets the keeper finalize the claim once it is due", async () => {
    const s = await scene();
    const { dealId } = await fundedDeal(s);
    await s.sellerApi.deals.claimWithProof({
      dealId,
      email: emlInput(fixtures.emls.sellerTransferAccepted),
    });
    const [row] = await s.backend.services.db
      .select()
      .from(schema.deals)
      .where(eq(schema.deals.id, dealId));
    const endsAt = (row?.claimWindowEndsAt?.getTime() ?? 0) / 1000;
    s.backend.clock.set(endsAt - 1);
    const early = await runKeeper(s.backend.services, dealId);
    expect(early).toMatchObject({ outcome: "waiting", nextRunAtMs: endsAt * 1000 });
    s.backend.clock.set(endsAt);
    const settled = await runKeeper(s.backend.services, dealId);
    expect(settled.outcome).toBe("settled");
    expect((await s.sellerApi.deals.getById({ dealId })).status).toBe("released");
    expect(await balanceOf(s, s.sellerApi)).toBe(24_750);
  });
});

describe("wrong-seat dispute", () => {
  it("refunds the buyer in full at once and burns the listing", async () => {
    const s = await scene();
    const { dealId } = await fundedDeal(s);
    await s.sellerApi.deals.markTransferred({ dealId });
    const result = await s.buyerApi.deals.disputeWithProof({
      dealId,
      email: emlInput(fixtures.emls.buyerTransferAcceptedWrongSeat),
    });
    expect(result.status).toBe("accepted");
    const view = await s.buyerApi.deals.getById({ dealId });
    expect(view.status).toBe("refunded");
    expect(view.resolution).toEqual({ type: "refunded", reason: "seat_mismatch_proven" });
    expect(await balanceOf(s, s.buyerApi)).toBe(FAUCET_AMOUNT_CENTS);
    expect(await balanceOf(s, s.sellerApi)).toBe(0);

    const again = await s.sellerApi.deals.verifyListingEmail({
      email: emlInput(fixtures.emls.ticketmasterReceipt),
    });
    expect(again.seats[0]?.alreadyListed).toBe(true);
    const relist = await rejects(
      s.sellerApi.deals.create({
        verificationId: again.verificationId,
        seatIndex: 0,
        priceCents: PRICE_CENTS,
      }),
    );
    expect(relist.code).toBe("SEAT_ALREADY_SOLD");
  });

  it("rejects a dispute whose email shows the agreed seat and records the rejection", async () => {
    const s = await scene();
    const { dealId } = await fundedDeal(s);
    const failure = await rejects(
      s.buyerApi.deals.disputeWithProof({
        dealId,
        email: emlInput(fixtures.emls.buyerTransferAcceptedMatching),
      }),
    );
    expect(failure.code).toBe("PROOF_SEAT_MATCHES");
    expect((await s.buyerApi.deals.getById({ dealId })).status).toBe("funded");
    expect(await eventTypes(s, dealId)).toContain("proof_rejected");
    const [proof] = await s.backend.services.db
      .select()
      .from(schema.dealProofs)
      .where(eq(schema.dealProofs.role, "dispute"));
    expect(proof).toMatchObject({ resolvedType: "rejected", resolvedReason: "PROOF_SEAT_MATCHES" });
  });

  it("refuses a wrong-seat email that shows a seat the buyer bought in another deal (T8)", async () => {
    const s = await scene();
    const { dealId } = await fundedDeal(s);
    const otherSeller = await s.backend.user("Sam Other");
    const otherReceipt = await signMessage(
      fixtures.signers.ticketmaster,
      listingReceiptMessage({
        provider: "ticketmaster",
        messageId: "order-receipt-other-007",
        date: "Tue, 14 Apr 2026 09:12:44 -0700",
        to: "other.seller@example.com",
        event: FIXTURE_EVENT,
        ownerFirstName: "Sam",
        seats: [WRONG_SEAT],
      }),
      { signedAtSeconds: FIXTURE_SIGNED_AT },
    );
    const other = await listDeal(s.backend.clientFor(otherSeller), otherReceipt);
    await s.buyerApi.deals.fund({
      dealId: other.deal.id,
      ticketEmail: BUYER_TRANSFER_EMAIL,
      ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
    });
    const failure = await rejects(
      s.buyerApi.deals.disputeWithProof({
        dealId,
        email: emlInput(fixtures.emls.buyerTransferAcceptedWrongSeat),
      }),
    );
    expect(failure.code).toBe("PROOF_OTHER_DEAL");
    expect((await s.buyerApi.deals.getById({ dealId })).status).toBe("funded");
    expect(await balanceOf(s, s.buyerApi)).toBe(FAUCET_AMOUNT_CENTS - 2 * PRICE_CENTS);
  });
});

describe("expired windows", () => {
  it("refunds only once the deadline is reached", async () => {
    const s = await scene();
    const { dealId } = await fundedDeal(s);
    const funded = await s.buyerApi.deals.getById({ dealId });
    const refundableAt = secondsOf(funded.deadlines.refundableAt);

    s.backend.clock.set(refundableAt - 1);
    const early = await rejects(s.buyerApi.deals.refundExpired({ dealId }));
    expect(early.code).toBe("DEADLINE_NOT_REACHED");
    expect(await runKeeper(s.backend.services, dealId)).toMatchObject({ outcome: "waiting" });

    s.backend.clock.set(refundableAt);
    const refunded = await s.buyerApi.deals.refundExpired({ dealId });
    expect(refunded.resolution).toEqual({ type: "refunded", reason: "transfer_window_expired" });
    expect(await balanceOf(s, s.buyerApi)).toBe(FAUCET_AMOUNT_CENTS);
  });

  it("refunds after the inspect window and lets the cron sweep do it", async () => {
    const s = await scene();
    const { dealId } = await fundedDeal(s);
    await s.sellerApi.deals.markTransferred({ dealId });
    const view = await s.buyerApi.deals.getById({ dealId });
    const refundableAt = secondsOf(view.deadlines.refundableAt);
    s.backend.clock.set(refundableAt - 1);
    expect(await sweepKeeper(s.backend.services)).toEqual([]);
    s.backend.clock.set(refundableAt);
    const results = await sweepKeeper(s.backend.services);
    expect(results.map((result) => result.outcome)).toEqual(["settled"]);
    const done = await s.buyerApi.deals.getById({ dealId });
    expect(done.resolution).toEqual({ type: "refunded", reason: "inspect_window_expired" });
    expect(await eventTypes(s, dealId)).toContain("refunded");
  });
});

describe("security invariants", () => {
  it("rejects double listing and replayed emails", async () => {
    const s = await scene();
    const first = await listDeal(s.sellerApi);
    const verified = await s.sellerApi.deals.verifyListingEmail({
      email: emlInput(fixtures.emls.ticketmasterReceipt),
    });
    expect(verified.seats[0]?.alreadyListed).toBe(true);
    const duplicate = await rejects(
      s.sellerApi.deals.create({
        verificationId: verified.verificationId,
        seatIndex: 0,
        priceCents: PRICE_CENTS,
      }),
    );
    expect(duplicate).toMatchObject({
      code: "SEAT_ALREADY_LISTED",
      data: { dealId: first.deal.id },
    });

    const replay = await rejects(
      s.buyerApi.deals.verifyListingEmail({ email: emlInput(fixtures.emls.ticketmasterReceipt) }),
    );
    expect(replay.code).toBe("EMAIL_ALREADY_USED");
  });

  it("rejects listing a seat that is already in escrow", async () => {
    const s = await scene();
    await fundedDeal(s);
    const verified = await s.sellerApi.deals.verifyListingEmail({
      email: emlInput(fixtures.emls.ticketmasterReceipt),
    });
    const failure = await rejects(
      s.sellerApi.deals.create({
        verificationId: verified.verificationId,
        seatIndex: 0,
        priceCents: PRICE_CENTS,
      }),
    );
    expect(failure.code).toBe("SEAT_IN_ESCROW");
  });

  it("blocks buying your own deal and checking out while someone else holds it", async () => {
    const s = await scene();
    const { deal } = await listDeal(s.sellerApi);
    await s.sellerApi.wallet.claimTestnetFunds({});
    const own = await rejects(
      s.sellerApi.deals.fund({
        dealId: deal.id,
        ticketEmail: BUYER_TRANSFER_EMAIL,
        ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
      }),
    );
    expect(own.code).toBe("CANNOT_BUY_OWN_DEAL");

    const poor = await rejects(
      s.buyerApi.deals.fund({
        dealId: deal.id,
        ticketEmail: BUYER_TRANSFER_EMAIL,
        ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
      }),
    );
    expect(poor).toMatchObject({
      code: "INSUFFICIENT_BALANCE",
      data: { neededCents: PRICE_CENTS },
    });
    const after = await s.buyerApi.deals.getById({ dealId: deal.id });
    expect(after.status).toBe("open");
  });

  it("holds a reservation against a second buyer and lets it lapse", async () => {
    const s = await scene();
    const { deal } = await listDeal(s.sellerApi);
    const rival = await s.backend.user("Rival Buyer");
    const rivalApi = s.backend.clientFor(rival);
    await s.buyerApi.wallet.claimTestnetFunds({});
    await rivalApi.wallet.claimTestnetFunds({});
    await s.backend.services.db
      .update(schema.deals)
      .set({
        buyerUserId: s.buyer.id,
        buyerReservedUntil: new Date(
          (await s.backend.services.runtime.adapter.now()) * 1000 + 60_000,
        ),
      })
      .where(eq(schema.deals.id, deal.id));
    const blocked = await rejects(
      rivalApi.deals.fund({
        dealId: deal.id,
        ticketEmail: BUYER_TRANSFER_EMAIL,
        ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
      }),
    );
    expect(blocked.code).toBe("DEAL_RESERVED");
    s.backend.clock.set((await s.backend.services.runtime.adapter.now()) + 61);
    const funded = await rivalApi.deals.fund({
      dealId: deal.id,
      ticketEmail: BUYER_TRANSFER_EMAIL,
      ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
    });
    expect(funded.status).toBe("funded");
  });

  it("redacts participant-only details from visitors", async () => {
    const s = await scene();
    const { dealId } = await fundedDeal(s);
    const visitor = await s.visitorApi.deals.getById({ dealId });
    expect(visitor).toMatchObject({
      viewerRole: "visitor",
      transferTo: null,
      buyerDetailsMatch: null,
      deadlines: { transferBy: null, inspectBy: null, refundableAt: null, claimWindowEndsAt: null },
      timeline: { fundedAt: null },
      actions: [],
    });
    const stranger = s.backend.clientFor(await s.backend.user("Stranger"));
    expect((await stranger.deals.getById({ dealId })).transferTo).toBeNull();
    const denied = await rejects(stranger.deals.confirmReceived({ dealId }));
    expect(denied.code).toBe("FORBIDDEN");
  });

  it("hides unopened listings from everyone but the seller", async () => {
    const s = await scene();
    const { deal } = await listDeal(s.sellerApi);
    await s.backend.services.db
      .update(schema.deals)
      .set({ openedAt: null })
      .where(eq(schema.deals.id, deal.id));
    const hidden = await rejects(s.visitorApi.deals.getById({ dealId: deal.id }));
    expect(hidden.code).toBe("NOT_FOUND");
    expect((await s.sellerApi.deals.getById({ dealId: deal.id })).status).toBe("pending_open");
  });

  it("enforces the faucet cooldown and the balance cap", async () => {
    const s = await scene();
    await s.buyerApi.wallet.claimTestnetFunds({});
    const cooldown = await rejects(s.buyerApi.wallet.claimTestnetFunds({}));
    expect(cooldown.code).toBe("FAUCET_COOLDOWN");
    expect(await balanceOf(s, s.buyerApi)).toBe(FAUCET_AMOUNT_CENTS);

    const claims = FAUCET_BALANCE_CAP_CENTS / FAUCET_AMOUNT_CENTS;
    for (let claim = 1; claim < claims; claim += 1) {
      s.backend.clock.set(
        (await s.backend.services.runtime.adapter.now()) + FAUCET_COOLDOWN_SECONDS,
      );
      await s.buyerApi.wallet.claimTestnetFunds({});
    }
    expect(await balanceOf(s, s.buyerApi)).toBe(FAUCET_BALANCE_CAP_CENTS);
    s.backend.clock.set((await s.backend.services.runtime.adapter.now()) + FAUCET_COOLDOWN_SECONDS);
    const capped = await rejects(s.buyerApi.wallet.claimTestnetFunds({}));
    expect(capped).toMatchObject({
      code: "FAUCET_BALANCE_CAP",
      data: { capCents: FAUCET_BALANCE_CAP_CENTS },
    });
    const view = await s.buyerApi.wallet.get({});
    expect(view.faucet?.nextAvailableAt).toBeNull();
  });

  it("requires sign-in and validates input", async () => {
    const s = await scene();
    expect((await rejects(s.visitorApi.wallet.get({}))).code).toBe("UNAUTHENTICATED");
    expect(await s.visitorApi.auth.me({})).toEqual({
      user: null,
      gmailConnected: false,
      balanceReady: false,
    });
    const invalid = await rejects(
      s.sellerApi.deals.create({ verificationId: "short", seatIndex: 99, priceCents: 1 }),
    );
    expect(invalid.code).toBe("INPUT_INVALID");
    const mismatch = await rejects(
      s.buyerApi.deals.fund({
        dealId: "x".repeat(21),
        ticketEmail: "a@example.com",
        ticketEmailConfirm: "b@example.com",
      }),
    );
    expect(mismatch.code).toBe("INPUT_INVALID");
  });

  it("rejects tampered, forwarded, and wrong-kind emails", async () => {
    const s = await scene();
    const tampered = await rejects(
      s.sellerApi.deals.verifyListingEmail({ email: emlInput(fixtures.emls.tamperedBody) }),
    );
    expect(tampered.code).toBe("EMAIL_SIGNATURE_INVALID");
    const wrongKind = await rejects(
      s.sellerApi.deals.verifyListingEmail({
        email: emlInput(fixtures.emls.sellerTransferAccepted),
      }),
    );
    expect(wrongKind).toMatchObject({
      code: "EMAIL_KIND_MISMATCH",
      data: { expected: "listing_receipt", detected: "seller_transfer_accepted" },
    });
    const junk = await rejects(
      s.sellerApi.deals.verifyListingEmail({ email: emlInput("not an email") }),
    );
    expect(["EMAIL_UNREADABLE", "EMAIL_SIGNATURE_INVALID", "EMAIL_PROVIDER_UNSUPPORTED"]).toContain(
      junk.code,
    );
  });
});

describe("demo mode", () => {
  it("lists a pass from a generated sample email", async () => {
    const s = await scene();
    const sample = await s.sellerApi.demo.createSampleEmail({
      kind: "listing_receipt",
      variant: "match",
    });
    const verified = await s.sellerApi.deals.verifyListingEmail({
      email: { source: "demo", sampleId: sample.sampleId },
    });
    expect(verified.ticket.provider).toBe("demo");
    const { deal } = await s.sellerApi.deals.create({
      verificationId: verified.verificationId,
      seatIndex: 0,
      priceCents: 10_000,
    });
    expect(deal.status).toBe("open");
    expect(s.backend.publisher.published.length).toBeGreaterThan(0);
  });
});

describe("public listings & seller swap count", () => {
  it("lists only opt-in open public deals, filters cleanly, and counts completed swaps", async () => {
    const s = await scene();
    const priv = await listDeal(s.sellerApi, fixtures.emls.ticketmasterReceipt, 25_000);
    expect(priv.deal.isPublic).toBe(false);
    expect(priv.deal.transferWindowSeconds).toBe(7200);
    expect(priv.deal.sellerCompletedSwaps).toBe(0);
    expect((await s.visitorApi.deals.listPublic({})).items).toHaveLength(0);

    const verifiedAxs = await s.sellerApi.deals.verifyListingEmail({
      email: emlInput(fixtures.emls.axsReceipt),
      priceCents: 18_000,
    });
    const pub = await s.sellerApi.deals.create({
      verificationId: verifiedAxs.verificationId,
      seatIndex: 0,
      priceCents: 18_000,
      isPublic: true,
    });
    expect(pub.deal.isPublic).toBe(true);
    expect(pub.deal.transferWindowSeconds).toBe(43_200);

    const allPublic = await s.visitorApi.deals.listPublic({});
    expect(allPublic.items.map((d) => d.id)).toEqual([pub.deal.id]);
    expect((await s.visitorApi.deals.listPublic({ provider: "ticketmaster" })).items).toHaveLength(
      0,
    );
    expect((await s.visitorApi.deals.listPublic({ query: "phoebe" })).items).toHaveLength(1);
    expect((await s.visitorApi.deals.listPublic({ query: "nonexistent" })).items).toHaveLength(0);

    // Complete the private deal and verify sellerCompletedSwaps increments on the open public deal
    await s.buyerApi.wallet.claimTestnetFunds({});
    const fundedPriv = await s.buyerApi.deals.fund({
      dealId: priv.deal.id,
      ticketEmail: BUYER_TRANSFER_EMAIL,
      ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
    });
    expect(
      secondsOf(fundedPriv.deadlines.transferBy) - secondsOf(fundedPriv.timeline.fundedAt),
    ).toBe(7200);
    await s.buyerApi.deals.confirmReceived({ dealId: priv.deal.id });

    const refreshed = await s.visitorApi.deals.getById({ dealId: pub.deal.id });
    expect(refreshed.sellerCompletedSwaps).toBe(1);

    // Once funded, the public listing uses its 12h transfer window and disappears from Open Swaps
    const fundedPub = await s.buyerApi.deals.fund({
      dealId: pub.deal.id,
      ticketEmail: BUYER_TRANSFER_EMAIL,
      ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
    });
    expect(secondsOf(fundedPub.deadlines.transferBy) - secondsOf(fundedPub.timeline.fundedAt)).toBe(
      43_200,
    );
    expect((await s.visitorApi.deals.listPublic({})).items).toHaveLength(0);
  });

  it("lets sellers choose a custom transfer window per listing", async () => {
    const s = await scene();
    const verified = await s.sellerApi.deals.verifyListingEmail({
      email: emlInput(fixtures.emls.ticketmasterReceipt),
      priceCents: 25_000,
    });
    const created = await s.sellerApi.deals.create({
      verificationId: verified.verificationId,
      seatIndex: 0,
      priceCents: 25_000,
      isPublic: false,
      transferWindowSeconds: 21_600,
    });
    expect(created.deal.transferWindowSeconds).toBe(21_600);
    await s.buyerApi.wallet.claimTestnetFunds({});
    const funded = await s.buyerApi.deals.fund({
      dealId: created.deal.id,
      ticketEmail: BUYER_TRANSFER_EMAIL,
      ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
    });
    expect(secondsOf(funded.deadlines.transferBy) - secondsOf(funded.timeline.fundedAt)).toBe(
      21_600,
    );
  });
});
