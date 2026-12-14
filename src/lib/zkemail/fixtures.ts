import { createStaticKeyResolver } from "./dkim";
import { buyerAcceptedMessage, listingReceiptMessage, sellerAcceptedMessage } from "./samples";
import type { SampleEvent, SampleSeat } from "./samples";
import { createDkimSigner, signMessage } from "./signer";
import type { DkimSigner } from "./signer";
import type { DkimKeyResolver, DkimPublicKey } from "./types";

/** Test-only: fresh RSA-2048 keys and signed `.eml` fixtures generated at test time. */

export const FIXTURE_EVENT: SampleEvent = {
  name: "Zach Bryan: The Quittin Time Tour",
  dateLine: "Sat • Jun 20, 2026 • 7:30 PM",
  venue: "Oracle Park, San Francisco, CA",
};

export const AGREED_SEAT: SampleSeat = { section: "112", row: "14", seat: "7" };
export const WRONG_SEAT: SampleSeat = { section: "214", row: "3", seat: "7" };

export interface FixtureSet {
  resolver: DkimKeyResolver;
  keyring: Record<string, DkimPublicKey>;
  signers: { ticketmaster: DkimSigner; axs: DkimSigner; demo: DkimSigner };
  scenario: {
    seller: string;
    buyer: string;
    sellerFirstName: string;
    maskedBuyer: string;
    /** Epoch seconds all fixture emails are signed at. */
    signedAtSeconds: number;
  };
  emls: {
    ticketmasterReceipt: string;
    axsReceipt: string;
    demoReceipt: string;
    sellerTransferAccepted: string;
    buyerTransferAcceptedMatching: string;
    buyerTransferAcceptedWrongSeat: string;
    tamperedBody: string;
  };
}

const SELLER_INBOX = "seller@example.com";
const BUYER_INBOX = "Fan.Buyer@Example.com";

function base(provider: "ticketmaster" | "axs" | "demo", id: string, to: string) {
  return {
    provider,
    messageId: id,
    date: "Tue, 14 Apr 2026 09:12:44 -0700",
    to,
    event: FIXTURE_EVENT,
  };
}

export async function buildFixtureSet(signedAtSeconds = 1_777_000_000): Promise<FixtureSet> {
  const ticketmaster = await createDkimSigner("ticketmaster.com", "tm2026");
  const axs = await createDkimSigner("axs.com", "axs2026");
  const demo = await createDkimSigner("demo-mail.passvouch.app", "pv1");
  const keyring: Record<string, DkimPublicKey> = {
    "tm2026._domainkey.ticketmaster.com": ticketmaster.publicKey,
    "axs2026._domainkey.axs.com": axs.publicKey,
    "pv1._domainkey.demo-mail.passvouch.app": demo.publicKey,
  };
  const options = { signedAtSeconds };
  const ticketmasterReceipt = await signMessage(
    ticketmaster,
    listingReceiptMessage({
      ...base("ticketmaster", "order-receipt-001", SELLER_INBOX),
      ownerFirstName: "Pat",
      seats: [AGREED_SEAT],
    }),
    options,
  );
  const axsReceipt = await signMessage(
    axs,
    listingReceiptMessage({
      ...base("axs", "order-receipt-002", SELLER_INBOX),
      event: {
        name: "Phoebe Bridgers",
        dateLine: "Fri, Aug 14, 2026 at 8:00 PM",
        venue: "Red Rocks",
      },
      ownerFirstName: "Pat",
      seats: [{ section: "14", row: "22", seat: "5" }],
      orderId: "AXS-7765120934",
    }),
    options,
  );
  const demoReceipt = await signMessage(
    demo,
    listingReceiptMessage({
      ...base("demo", "order-receipt-003", SELLER_INBOX),
      ownerFirstName: "Pat",
      seats: [AGREED_SEAT],
    }),
    options,
  );
  const sellerTransferAccepted = await signMessage(
    ticketmaster,
    sellerAcceptedMessage({
      ...base("ticketmaster", "transfer-accepted-seller-004", SELLER_INBOX),
      maskedRecipient: "f*@example.com",
    }),
    options,
  );
  const buyerBase = base("ticketmaster", "transfer-accepted-buyer-005", BUYER_INBOX.toLowerCase());
  const buyerTransferAcceptedMatching = await signMessage(
    ticketmaster,
    buyerAcceptedMessage({ ...buyerBase, senderFirstName: "Pat S.", seats: [AGREED_SEAT] }),
    options,
  );
  const buyerTransferAcceptedWrongSeat = await signMessage(
    ticketmaster,
    buyerAcceptedMessage({
      ...buyerBase,
      messageId: "transfer-accepted-buyer-006",
      senderFirstName: "Pat S.",
      seats: [WRONG_SEAT],
    }),
    options,
  );
  const tamperedBody = sellerTransferAccepted.replace(
    "Zach Bryan: The Quittin Time Tour",
    "Zach Bryan: The Quittin Time Tour VIP",
  );

  return {
    resolver: createStaticKeyResolver(keyring),
    keyring,
    signers: { ticketmaster, axs, demo },
    scenario: {
      seller: SELLER_INBOX,
      buyer: BUYER_INBOX,
      sellerFirstName: "Pat",
      maskedBuyer: "f*@example.com",
      signedAtSeconds,
    },
    emls: {
      ticketmasterReceipt,
      axsReceipt,
      demoReceipt,
      sellerTransferAccepted,
      buyerTransferAcceptedMatching,
      buyerTransferAcceptedWrongSeat,
      tamperedBody,
    },
  };
}
