export type TicketProvider = "ticketmaster" | "axs";

export interface SeatLocation {
  section: string;
  row: string;
  seat: string;
}

export interface EventIdentity {
  name: string;
  /** Local wall-clock start in `YYYY-MM-DDTHH:mm`, no zone (receipts carry none). */
  startsAtLocal: string;
  venue: string | null;
}

export interface DkimPublicKey {
  /** DER `SubjectPublicKeyInfo` of an RSA key. */
  spki: Uint8Array;
}

/** Resolves the DKIM TXT record for `selector._domainkey.domain`; `null` when absent or revoked. */
export type DkimKeyResolver = (domain: string, selector: string) => Promise<DkimPublicKey | null>;

export type DkimFailureReason =
  | "no-signature"
  | "malformed-signature"
  | "unsupported-algorithm"
  | "unsupported-body-length-tag"
  | "signature-expired"
  | "from-not-signed"
  | "from-domain-misaligned"
  | "key-not-found"
  | "key-lookup-failed"
  | "key-too-weak"
  | "body-hash-mismatch"
  | "signature-mismatch";

export type DkimResult =
  | {
      ok: true;
      domain: string;
      selector: string;
      bodyHash: string;
      signedAt: string | null;
      /** Only the header instances covered by the verified signature (bottom-most per name). */
      signed: ParsedHeaders;
      /** Every header in the message, signed or not; safe for MIME structure only. */
      headers: ParsedHeaders;
      body: string;
    }
  | { ok: false; reason: DkimFailureReason; detail?: string };

export interface ParsedHeaders {
  /** Lower-cased name to unfolded values in message order. */
  all: ReadonlyMap<string, readonly string[]>;
  first(name: string): string | undefined;
}

export interface ListingReceipt {
  kind: "listing-receipt";
  provider: TicketProvider;
  orderId: string;
  event: EventIdentity;
  seat: SeatLocation;
}

export interface SellerClaimEmail {
  kind: "seller-transfer-accepted";
  provider: TicketProvider;
  event: EventIdentity;
  /** Provider-masked recipient such as `j***@g***.com`; never the full address. */
  maskedRecipient: string | null;
  acceptedAtIso: string;
}

export interface BuyerDisputeEmail {
  kind: "buyer-transfer-accepted";
  provider: TicketProvider;
  event: EventIdentity;
  seat: SeatLocation;
  buyerEmail: string;
  acceptedAtIso: string;
}

export type ParseFailureReason =
  | "unknown-provider"
  | "wrong-email-kind"
  | "missing-order-id"
  | "missing-event"
  | "missing-date"
  | "missing-seat"
  | "missing-recipient"
  | "unsigned-required-header";

export type ParseResult<T> = { ok: true; value: T } | { ok: false; reason: ParseFailureReason };

export interface ReceiptHashes {
  seatHash: `0x${string}`;
  listingNullifier: `0x${string}`;
}

export interface ClaimHashes {
  acceptNullifier: `0x${string}`;
}

export interface DisputeHashes {
  seatHash: `0x${string}`;
  acceptNullifier: `0x${string}`;
  buyerEmailHash: `0x${string}`;
}

export type VerificationFailure =
  | { ok: false; stage: "dkim"; reason: DkimFailureReason; detail?: string }
  | { ok: false; stage: "parse"; reason: ParseFailureReason }
  | { ok: false; stage: "policy"; reason: PolicyFailureReason };

export type PolicyFailureReason =
  | "event-mismatch"
  | "accepted-before-lock"
  | "buyer-email-mismatch";

export type Verification<T, H> =
  | { ok: true; dkimDomain: string; dkimSelector: string; email: T; hashes: H }
  | VerificationFailure;

export interface ListingExpectations {
  eventKey?: string;
}

export interface ClaimExpectations {
  eventKey: string;
  /** ISO instant the escrow was locked; acceptance must be at or after it. */
  lockedAtIso: string;
}

export interface DisputeExpectations {
  eventKey: string;
  lockedAtIso: string;
  /** Exact Ticketmaster/AXS email the buyer entered at checkout. */
  buyerEmail: string;
}

export interface DisputeVerdict {
  sellerFraud: boolean;
  /** Fields that differ between the agreed and the proved seat. */
  differences: readonly (keyof SeatLocation)[];
}
