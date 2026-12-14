// one describe block per adapter
/* oxlint-disable max-lines-per-function */
import { beforeEach, describe, expect, it } from "vitest";

import { buyerEmailHash, recipientHintHash } from "../../../shared/canonical";
import { centsToUnits } from "../../../shared/deal-status";
import { EscrowRevertError } from "../adapter";
import type { Hex32 } from "../adapter";
import { asHex32 } from "../brands";
import { LocalSimulatorEscrowAdapter, SIM_FEE_RECIPIENT } from "./adapter";
import { createSimHarness } from "./harness";
import type { SimHarness } from "./harness";

const PRICE_CENTS = 25_000;
const AMOUNT = centsToUnits(PRICE_CENTS);

async function revertOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof EscrowRevertError) return error.revert;
    throw error;
  }
  throw new Error("expected a revert");
}

function refOf(label: string): Hex32 {
  return asHex32(`0x${Buffer.from(label).toString("hex").padStart(64, "0")}`);
}

describe("local simulator escrow", () => {
  let h: SimHarness;
  const seller = () => h.actor("seller");
  const buyer = () => h.actor("buyer");

  async function openListing(ref = refOf("one")) {
    const proof = await h.proof(
      h.fixtures.emls.ticketmasterReceipt,
      "listing_receipt",
      seller(),
      0,
    );
    await h.adapter.openDeal(seller(), { ref, amount: AMOUNT, proof });
    return h.adapter.computeDealId(seller().address, ref);
  }

  async function fundDeal(dealId: Hex32) {
    await h.adapter.wallets.mintTestFunds(buyer().address, AMOUNT * 2n);
    const verified = await h.verified(h.fixtures.emls.ticketmasterReceipt, "listing_receipt");
    const commitment = h.adapter.buyerEmailCommitment(
      dealId,
      buyerEmailHash(h.fixtures.scenario.buyer),
    );
    await h.adapter.fund(buyer(), {
      dealId,
      amount: AMOUNT,
      buyerEmailCommitment: commitment,
      recipientHintHash: recipientHintHash(h.fixtures.scenario.buyer, verified.providerName),
    });
  }

  beforeEach(async () => {
    h = await createSimHarness();
  });

  it("opens a deal from an attested listing receipt", async () => {
    const dealId = await openListing();
    const deal = await h.adapter.getDeal(dealId);
    expect(deal?.state).toBe(1);
    expect(deal?.amount).toBe(AMOUNT);
    expect(deal?.fee).toBe(centsToUnits(250));
  });

  it("pays seller 99% and fee recipient exactly 1% on buyer confirmation", async () => {
    const dealId = await openListing();
    await fundDeal(dealId);
    await h.adapter.markTransferred(seller(), dealId);
    await h.adapter.confirmReceived(buyer(), dealId);
    const deal = await h.adapter.getDeal(dealId);
    expect(deal?.state).toBe(5);
    expect(await h.adapter.wallets.getTokenBalance(seller().address)).toBe(centsToUnits(24_750));
    expect(await h.adapter.wallets.getTokenBalance(SIM_FEE_RECIPIENT)).toBe(centsToUnits(250));
    expect(await h.adapter.wallets.getTokenBalance(h.adapter.escrowAddress)).toBe(0n);
  });

  it("rejects a second listing of the same seat while the first is in escrow", async () => {
    const dealId = await openListing(refOf("one"));
    await fundDeal(dealId);
    const proof = await h.proof(
      h.fixtures.emls.ticketmasterReceipt,
      "listing_receipt",
      seller(),
      0,
    );
    await h.adapter.openDeal(seller(), { ref: refOf("two"), amount: AMOUNT, proof });
    const second = h.adapter.computeDealId(seller().address, refOf("two"));
    const verified = await h.verified(h.fixtures.emls.ticketmasterReceipt, "listing_receipt");
    const buyer2 = h.actor("buyer2");
    await h.adapter.wallets.mintTestFunds(buyer2.address, AMOUNT);
    const revert = await revertOf(
      h.adapter.fund(buyer2, {
        dealId: second,
        amount: AMOUNT,
        buyerEmailCommitment: h.adapter.buyerEmailCommitment(
          second,
          buyerEmailHash("b2@example.com"),
        ),
        recipientHintHash: recipientHintHash("b2@example.com", verified.providerName),
      }),
    );
    expect(revert).toBe("SeatInEscrow");
  });

  it("burns the listing after a release so the seat cannot be listed again", async () => {
    const dealId = await openListing();
    await fundDeal(dealId);
    await h.adapter.confirmReceived(buyer(), dealId);
    const proof = await h.proof(
      h.fixtures.emls.ticketmasterReceipt,
      "listing_receipt",
      seller(),
      0,
    );
    const revert = await revertOf(
      h.adapter.openDeal(seller(), { ref: refOf("again"), amount: AMOUNT, proof }),
    );
    expect(revert).toBe("SeatAlreadySold");
  });

  it("refuses to let the seller buy their own listing", async () => {
    const dealId = await openListing();
    const verified = await h.verified(h.fixtures.emls.ticketmasterReceipt, "listing_receipt");
    await h.adapter.wallets.mintTestFunds(seller().address, AMOUNT);
    const revert = await revertOf(
      h.adapter.fund(seller(), {
        dealId,
        amount: AMOUNT,
        buyerEmailCommitment: h.adapter.buyerEmailCommitment(
          dealId,
          buyerEmailHash("s@example.com"),
        ),
        recipientHintHash: recipientHintHash("s@example.com", verified.providerName),
      }),
    );
    expect(revert).toBe("SellerCannotBuy");
  });

  it("finalizes a seller claim only after the challenge window", async () => {
    const dealId = await openListing();
    await fundDeal(dealId);
    await h.adapter.markTransferred(seller(), dealId);
    const proof = await h.proof(
      h.fixtures.emls.sellerTransferAccepted,
      "seller_transfer_accepted",
      seller(),
    );
    await h.adapter.claimWithProof(seller(), { dealId, proof });
    const deal = await h.adapter.getDeal(dealId);
    expect(deal?.state).toBe(4);
    expect(await revertOf(h.adapter.finalizeClaim(dealId))).toBe("ChallengeWindowOpen");
    h.clock.set(deal!.claimWindowEndsAt - 1);
    expect(await revertOf(h.adapter.finalizeClaim(dealId))).toBe("ChallengeWindowOpen");
    h.clock.set(deal!.claimWindowEndsAt);
    await h.adapter.finalizeClaim(dealId);
    expect((await h.adapter.getDeal(dealId))?.state).toBe(5);
    expect(await h.adapter.wallets.getTokenBalance(seller().address)).toBe(centsToUnits(24_750));
  });

  it("refunds the buyer in full and burns the listing on a wrong-seat dispute", async () => {
    const dealId = await openListing();
    await fundDeal(dealId);
    await h.adapter.markTransferred(seller(), dealId);
    const proof = await h.proof(
      h.fixtures.emls.buyerTransferAcceptedWrongSeat,
      "buyer_transfer_accepted",
      buyer(),
    );
    await h.adapter.disputeWithProof(buyer(), { dealId, proof });
    const deal = await h.adapter.getDeal(dealId);
    expect(deal?.state).toBe(6);
    expect(deal?.reason).toBe(3);
    expect(await h.adapter.wallets.getTokenBalance(buyer().address)).toBe(AMOUNT * 2n);
    const listing = await h.proof(
      h.fixtures.emls.ticketmasterReceipt,
      "listing_receipt",
      seller(),
      0,
    );
    expect(
      await revertOf(
        h.adapter.openDeal(seller(), { ref: refOf("relist"), amount: AMOUNT, proof: listing }),
      ),
    ).toBe("SeatAlreadySold");
  });

  it("rejects a dispute whose email proves the agreed seat", async () => {
    const dealId = await openListing();
    await fundDeal(dealId);
    const proof = await h.proof(
      h.fixtures.emls.buyerTransferAcceptedMatching,
      "buyer_transfer_accepted",
      buyer(),
    );
    expect(await revertOf(h.adapter.disputeWithProof(buyer(), { dealId, proof }))).toBe(
      "SeatMatches",
    );
  });

  it("refunds an expired deal at the deadline but not one second before", async () => {
    const dealId = await openListing();
    await fundDeal(dealId);
    const deal = await h.adapter.getDeal(dealId);
    const deadline = deal!.transferWindowEndsAt + (await h.adapter.timerConfig()).settlementGrace;
    h.clock.set(deadline - 1);
    expect(await revertOf(h.adapter.refundExpired(dealId))).toBe("DeadlineNotReached");
    h.clock.set(deadline);
    await h.adapter.refundExpired(dealId);
    const after = await h.adapter.getDeal(dealId);
    expect(after?.state).toBe(6);
    expect(after?.reason).toBe(4);
    expect(await h.adapter.wallets.getTokenBalance(buyer().address)).toBe(AMOUNT * 2n);
  });

  it("rejects a proof signed by an unknown attester", async () => {
    const proof = await h.proof(
      h.fixtures.emls.ticketmasterReceipt,
      "listing_receipt",
      seller(),
      0,
    );
    const other = new LocalSimulatorEscrowAdapter({
      db: h.testDb.db,
      clock: h.clock,
      attesterKey: `0x${"11".repeat(32)}`,
    });
    expect(
      await revertOf(other.openDeal(seller(), { ref: refOf("x"), amount: AMOUNT, proof })),
    ).toBe("InvalidProof");
  });

  it("replays logs by block range", async () => {
    const dealId = await openListing();
    await fundDeal(dealId);
    const { logs, toBlock } = await h.adapter.getLogs(0n, "latest");
    expect(logs.map((log) => log.name)).toEqual(["DealOpened", "DealFunded"]);
    expect(toBlock).toBe(3n);
    expect(logs.every((log) => log.dealId === dealId)).toBe(true);
  });

  it("rejects a non-whole-cent or out-of-range amount", async () => {
    const proof = await h.proof(
      h.fixtures.emls.ticketmasterReceipt,
      "listing_receipt",
      seller(),
      0,
    );
    expect(
      await revertOf(h.adapter.openDeal(seller(), { ref: refOf("a"), amount: AMOUNT + 1n, proof })),
    ).toBe("AmountNotWholeCents");
    expect(
      await revertOf(h.adapter.openDeal(seller(), { ref: refOf("b"), amount: 0n, proof })),
    ).toBe("AmountOutOfRange");
  });
});
