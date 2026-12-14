import { canonicalizeBody, canonicalizeHeader, createStaticKeyResolver, sha256 } from "./dkim";
import type { RawHeader } from "./dkim";
import { base64Encode, encodeQuotedPrintable, utf8Encode } from "./encoding";
import type { DkimKeyResolver, DkimPublicKey, SeatLocation } from "./types";

const SIGNED_HEADER_NAMES = [
  "from",
  "to",
  "subject",
  "date",
  "message-id",
  "mime-version",
  "content-type",
];

export interface DkimSigner {
  domain: string;
  selector: string;
  privateKey: CryptoKey;
  publicKey: DkimPublicKey;
}

export interface FixtureMessage {
  from: string;
  to: string;
  subject: string;
  date: string;
  messageId: string;
  lines: readonly string[];
}

export interface SignOptions {
  /** Epoch seconds for `t=`. */
  signedAtSeconds?: number;
  /** Epoch seconds for `x=`. */
  expiresAtSeconds?: number;
  /** Header names listed in `h=`; defaults to the full realistic set. */
  signedHeaders?: readonly string[];
  /** Extra tag text appended before `bh=`, such as `l=10;`. */
  extraTags?: string;
}

export async function createDkimSigner(domain: string, selector: string): Promise<DkimSigner> {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: Uint8Array.from([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  return { domain, selector, privateKey: pair.privateKey, publicKey: { spki } };
}

function header(name: string, value: string): RawHeader {
  return { name, value: ` ${value}` };
}

function buildBody(message: FixtureMessage, boundary: string): string {
  const text = message.lines.join("\r\n");
  const html = `<html><body>${message.lines.map((line) => `<p>${line}</p>`).join("\r\n")}</body></html>`;
  return [
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    encodeQuotedPrintable(text),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    encodeQuotedPrintable(html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

function foldBase64(value: string): string {
  return value.replaceAll(/(.{72})(?=.)/g, "$1\r\n\t");
}

/** Builds a multipart/alternative message and signs it with `c=relaxed/relaxed`, RSA-SHA256. */
export async function signMessage(
  signer: DkimSigner,
  message: FixtureMessage,
  options: SignOptions = {},
): Promise<string> {
  const boundary = `pv_${message.messageId.replaceAll(/\W/g, "").slice(0, 16)}`;
  const body = buildBody(message, boundary);
  const headers: RawHeader[] = [
    header("From", message.from),
    header("To", message.to),
    header("Subject", message.subject),
    header("Date", message.date),
    header("Message-ID", message.messageId),
    header("MIME-Version", "1.0"),
    header("Content-Type", `multipart/alternative; boundary="${boundary}"`),
  ];
  const bodyHash = base64Encode(await sha256(utf8Encode(canonicalizeBody(body, "relaxed"))));
  const signedNames = options.signedHeaders ?? SIGNED_HEADER_NAMES;
  const tags = [
    "v=1",
    "a=rsa-sha256",
    "c=relaxed/relaxed",
    `d=${signer.domain}`,
    `s=${signer.selector}`,
    `t=${options.signedAtSeconds ?? 1_777_000_000}`,
    options.expiresAtSeconds ? `x=${options.expiresAtSeconds}` : "",
    `h=${signedNames.join(":")}`,
    options.extraTags ?? "",
    `bh=${bodyHash}`,
    "b=",
  ].filter((tag) => tag !== "");
  const unsignedValue = ` ${tags.join("; ")}`;

  let signingInput = "";
  for (const name of signedNames) {
    const found = headers.toReversed().find((candidate) => candidate.name.toLowerCase() === name);
    if (found) signingInput += canonicalizeHeader(found, "relaxed");
  }
  signingInput += canonicalizeHeader(
    { name: "DKIM-Signature", value: unsignedValue },
    "relaxed",
  ).replace(/\r\n$/, "");
  const signature = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", signer.privateKey, utf8Encode(signingInput)),
  );
  const dkimHeader = `DKIM-Signature:${unsignedValue}${foldBase64(base64Encode(signature))}`;
  const rendered = headers.map((entry) => `${entry.name}:${entry.value}`);
  return `${[dkimHeader, ...rendered].join("\r\n")}\r\n\r\n${body}`;
}

export interface FixtureScenario {
  agreedSeat: SeatLocation;
  wrongSeat: SeatLocation;
  buyerEmail: string;
  lockedAtIso: string;
  ticketmasterEventKey: string;
  axsEventKey: string;
}

export interface FixtureSet {
  resolver: DkimKeyResolver;
  keyring: Record<string, DkimPublicKey>;
  signers: { ticketmaster: DkimSigner; axs: DkimSigner };
  scenario: FixtureScenario;
  emls: {
    ticketmasterReceipt: string;
    axsReceipt: string;
    sellerTransferAccepted: string;
    buyerTransferAcceptedMatching: string;
    buyerTransferAcceptedWrongSeat: string;
    tamperedBody: string;
  };
}

const TM_EVENT_LINES = [
  "Event: Zach Bryan: The Quittin Time Tour",
  "Date: Sat, Jun 20, 2026 at 7:30 PM",
  "Venue: Oracle Park, San Francisco, CA",
];

const TM_SENDER_HOST = "email.ticketmaster.com";
const TM_FROM = `Ticketmaster <noreply@${TM_SENDER_HOST}>`;
const AXS_FROM = "AXS <noreply@axs.com>";

function messageId(local: string, host: string): string {
  return `<${local}@${host}>`;
}

const SELLER_INBOX = "seller@example.com";

async function buildReceipts(ticketmaster: DkimSigner, axs: DkimSigner) {
  const ticketmasterReceipt = await signMessage(ticketmaster, {
    from: TM_FROM,
    to: SELLER_INBOX,
    subject: "Your Order Is Confirmed",
    date: "Tue, 14 Apr 2026 09:12:44 -0700",
    messageId: messageId("order-receipt-001", TM_SENDER_HOST),
    lines: [
      "Your Order Is Confirmed",
      "Order #: 41-12345/NCA",
      ...TM_EVENT_LINES,
      "Sec 112, Row 14, Seat 7",
      "Total: $412.00",
    ],
  });
  const axsReceipt = await signMessage(axs, {
    from: AXS_FROM,
    to: SELLER_INBOX,
    subject: "Your AXS Order Confirmation",
    date: "Wed, 15 Apr 2026 18:03:10 +0000",
    messageId: messageId("order-receipt-002", "axs.com"),
    lines: [
      "Order Confirmation",
      "Confirmation # AXS-7765120934",
      "Event: Phoebe Bridgers",
      "Date: Fri, Aug 14, 2026 at 8:00 PM",
      "Venue: Red Rocks Amphitheatre, Morrison, CO",
      "Section: 14  Row: 22  Seat: 5",
      "Total: $188.50",
    ],
  });
  return { ticketmasterReceipt, axsReceipt };
}

async function buildAcceptances(ticketmaster: DkimSigner, buyerEmail: string) {
  const sellerTransferAccepted = await signMessage(ticketmaster, {
    from: TM_FROM,
    to: SELLER_INBOX,
    subject: "Transfer Accepted",
    date: "Sun, 03 May 2026 14:05:00 +0000",
    messageId: messageId("transfer-accepted-seller-003", TM_SENDER_HOST),
    lines: [
      "Transfer Accepted",
      "Good news! f***@e***.com accepted your tickets.",
      ...TM_EVENT_LINES,
    ],
  });
  const buyerMessage = (seatLine: string, date: string, id: string): FixtureMessage => ({
    from: TM_FROM,
    to: buyerEmail.toLowerCase(),
    subject: "You accepted your tickets",
    date,
    messageId: messageId(id, TM_SENDER_HOST),
    lines: [
      "You accepted tickets from Pat S.",
      ...TM_EVENT_LINES,
      seatLine,
      "Your tickets are in your account.",
    ],
  });
  const buyerTransferAcceptedMatching = await signMessage(
    ticketmaster,
    buyerMessage(
      "Sec 112, Row 14, Seat 7",
      "Sun, 03 May 2026 10:01:12 -0400",
      "transfer-accepted-buyer-004",
    ),
  );
  const buyerTransferAcceptedWrongSeat = await signMessage(
    ticketmaster,
    buyerMessage(
      "Sec 214, Row 3, Seat 7",
      "Sun, 03 May 2026 10:02:30 -0400",
      "transfer-accepted-buyer-005",
    ),
  );
  return { sellerTransferAccepted, buyerTransferAcceptedMatching, buyerTransferAcceptedWrongSeat };
}

/**
 * Generates fresh RSA-2048 keys and every realistic, DKIM-signed .eml the harness is tested
 * against.
 */
export async function buildFixtureSet(): Promise<FixtureSet> {
  const ticketmaster = await createDkimSigner("ticketmaster.com", "tm2026");
  const axs = await createDkimSigner("axs.com", "axs2026");
  const keyring: Record<string, DkimPublicKey> = {
    "tm2026._domainkey.ticketmaster.com": ticketmaster.publicKey,
    "axs2026._domainkey.axs.com": axs.publicKey,
  };
  const buyerEmail = "Fan.Buyer@Example.com";
  const receipts = await buildReceipts(ticketmaster, axs);
  const acceptances = await buildAcceptances(ticketmaster, buyerEmail);
  const tamperedBody = acceptances.sellerTransferAccepted.replace(
    "Event: Zach Bryan: The Quittin Time Tour",
    "Event: Zach Bryan: The Quittin Time Tour VIP",
  );

  return {
    resolver: createStaticKeyResolver(keyring),
    keyring,
    signers: { ticketmaster, axs },
    scenario: {
      agreedSeat: { section: "112", row: "14", seat: "7" },
      wrongSeat: { section: "214", row: "3", seat: "7" },
      buyerEmail,
      lockedAtIso: "2026-05-01T12:00:00Z",
      ticketmasterEventKey: "zach bryan the quittin time tour@2026-06-20T19:30",
      axsEventKey: "phoebe bridgers@2026-08-14T20:00",
    },
    emls: { ...receipts, ...acceptances, tamperedBody },
  };
}
