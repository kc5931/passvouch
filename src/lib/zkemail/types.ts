import type { Hex32, ProviderName } from "../../shared/canonical";

/** Providers with real-mail blueprints (`@zk-email/sdk`). */
export type TicketProvider = "ticketmaster" | "axs";
/** Every provider the harness recognizes, including the testnet-only demo sender. */
export type ProviderKey = TicketProvider | "demo";

export type EmailKindName =
  | "listing_receipt"
  | "seller_transfer_accepted"
  | "buyer_transfer_accepted";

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
  | "domain-not-allowed"
  | "key-too-weak"
  | "body-hash-mismatch"
  | "signature-mismatch";

export type DkimResult =
  | {
      ok: true;
      domain: string;
      selector: string;
      bodyHash: string;
      /** Raw RSA signature bytes of the verified `DKIM-Signature`. */
      signature: Uint8Array;
      /** `keccak256(RSA modulus, big-endian)`, the registry key hash. */
      publicKeyHash: `0x${string}`;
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

export interface VerifiedTicket {
  index: number;
  sectionDisplay: string;
  rowDisplay: string;
  seatDisplay: string;
  section: string;
  row: string;
  seat: string;
  seatHash: Hex32;
}

/** Normalized facts proven from one DKIM-verified email. */
export interface VerifiedEmail {
  kind: EmailKindName;
  provider: ProviderKey;
  providerName: ProviderName;
  dkimDomain: string;
  dkimSelector: string;
  dkimPublicKeyHash: Hex32;
  rawSha256: string;
  emailNullifier: Hex32;
  /** Epoch seconds: DKIM `t=` else the signed `Date:`. */
  emailTimestamp: number;
  toEmailHash: Hex32;
  eventNameDisplay: string;
  eventNameCanonical: string;
  /** `YYYY-MM-DD`. */
  eventDate: string;
  eventDay: number;
  venueDisplay: string | null;
  eventKeyHash: Hex32;
  tickets: VerifiedTicket[];
  recipientHintHash: Hex32 | null;
  nameHintHash: Hex32 | null;
}

export type ParseFailureReason =
  | "unknown-provider"
  | "wrong-email-kind"
  | "missing-event"
  | "missing-date"
  | "missing-seat"
  | "ticket-unsupported"
  | "missing-recipient"
  | "unsigned-required-header";

export type VerifyFailure =
  | { ok: false; stage: "dkim"; reason: DkimFailureReason; detail?: string }
  | {
      ok: false;
      stage: "parse";
      reason: ParseFailureReason;
      expected?: EmailKindName;
      detected?: EmailKindName | null;
    };

export type ParseResult<T> = { ok: true; value: T } | Extract<VerifyFailure, { stage: "parse" }>;
