import type { BlueprintProps, DecomposedRegex, ZkFramework } from "@zk-email/sdk";

import type { TicketProvider } from "./types";

export type BlueprintKind =
  | "listing-receipt"
  | "seller-transfer-accepted"
  | "buyer-transfer-accepted";

/**
 * Numeric value of `ZkFramework.Circom`; the enum lives in the SDK and importing it would load the
 * SDK.
 */
// The runtime enum would load the SDK eagerly, so the numeric member is asserted instead.
// oxlint-disable-next-line typescript/no-unsafe-enum-assignment
const CIRCOM = 1 as ZkFramework.Circom;

/**
 * Must equal the signing (`d=`) domain of the email: the SDK rejects a blueprint whose
 * `senderDomain` differs from the DKIM domain, and its own Ticketmaster blueprint uses
 * `email.ticketmaster.com`. Public key lookups on archive.zk.email confirm both live domains.
 */
const SENDER_DOMAIN: Record<TicketProvider, string> = {
  ticketmaster: "email.ticketmaster.com",
  axs: "axs.com",
};

/** The Circom circuit packs each public regex output into 31-byte field elements. */
const FIELD_BYTES = 31;

function slots(count: number): number {
  return count * FIELD_BYTES;
}

/** Same header budget as the SDK's published `TicketMasterInflight` blueprint. */
const EMAIL_HEADER_MAX_LENGTH = 1536;

const EMAIL_QUERY_SUBJECT: Record<BlueprintKind, string> = {
  "listing-receipt": "order",
  "seller-transfer-accepted": "transfer accepted",
  "buyer-transfer-accepted": "you accepted",
};

function field(
  location: DecomposedRegex["location"],
  name: string,
  label: string,
  maxLength: number,
  value: string,
): DecomposedRegex {
  return {
    name,
    location,
    maxLength,
    parts: [
      { isPublic: false, regexDef: label },
      { isPublic: true, regexDef: value },
    ],
  };
}

function bodyField(name: string, label: string, maxLength: number, value = "[^\\r\\n]+") {
  return field("body", name, label, maxLength, value);
}

/** Header regexes run on the relaxed-canonicalized header: lowercase names, no space after `:`. */
const TO_FIELD = field("header", "to", "(\\r\\n|^)to:", slots(4), "[^\\r\\n]+");

const EVENT_FIELDS: DecomposedRegex[] = [
  bodyField("eventName", "Event: ", slots(4)),
  bodyField("eventDate", "Date: ", slots(2)),
];

const SEAT_FIELDS: DecomposedRegex[] = [
  bodyField("section", "Sec(tion)?[.: ]+", slots(1), "[A-Za-z0-9]+"),
  bodyField("row", "Row[.: ]+", slots(1), "[A-Za-z0-9]+"),
  bodyField("seat", "Seats?[.: ]+", slots(2), "[0-9][0-9,\\- ]*"),
];

const ORDER_ID_FIELD = bodyField(
  "orderId",
  "(Order|Confirmation) *(#|No\\.?|Number):? *",
  24,
  "[A-Z0-9][A-Z0-9/\\-]+",
);

/**
 * Field order mirrors the public-signal layout of `ZkEmailGroth16Verifier`: recipient header, then
 * event, seat, and name hint. Seller emails carry no seat lines, so the seller circuit has none.
 */
const FIELDS: Record<BlueprintKind, DecomposedRegex[]> = {
  "listing-receipt": [
    TO_FIELD,
    ...EVENT_FIELDS,
    ...SEAT_FIELDS,
    bodyField("ownerName", "Hi ", slots(1), "[^,\\r\\n]+"),
    ORDER_ID_FIELD,
  ],
  "seller-transfer-accepted": [
    TO_FIELD,
    ...EVENT_FIELDS,
    bodyField("recipientHint", "accepted by ", slots(2), "[A-Za-z0-9._%+*\\-]+@[A-Za-z0-9.*\\-]+"),
  ],
  "buyer-transfer-accepted": [
    TO_FIELD,
    ...EVENT_FIELDS,
    ...SEAT_FIELDS,
    bodyField("senderName", "Transfer from ", slots(1), "[A-Za-z][A-Za-z.']*( [A-Z][A-Za-z.']*)?"),
  ],
};

/**
 * Blueprint definitions for `@zk-email/sdk`, ready to publish once real Ticketmaster/AXS `.eml`
 * samples confirm the regexes. Regexes mirror `parsers.ts` templates, which stay the source of
 * truth for the Workers-side check.
 */
export function blueprintProps(provider: TicketProvider, kind: BlueprintKind): BlueprintProps {
  const slugKind = kind.replaceAll("-", "_");
  return {
    title: `PassVouch ${provider} ${kind}`,
    description: `Proves a DKIM-signed ${provider} "${kind}" email without revealing its other contents.`,
    slug: `passvouch/${provider}_${slugKind}`,
    tags: ["passvouch", provider, kind],
    circuitName: `passvouch_${provider}_${slugKind}`,
    senderDomain: SENDER_DOMAIN[provider],
    emailQuery: `from:${SENDER_DOMAIN[provider]} subject:"${EMAIL_QUERY_SUBJECT[kind]}"`,
    emailBodyMaxLength: 4096,
    emailHeaderMaxLength: EMAIL_HEADER_MAX_LENGTH,
    removeSoftLinebreaks: true,
    clientZkFramework: CIRCOM,
    serverZkFramework: CIRCOM,
    isPublic: false,
    decomposedRegexes: FIELDS[kind],
  };
}

export interface HostedProof {
  proofId: string;
  publicOutputs: unknown;
  proofData: string;
}

interface ProofLike {
  getId(): string;
  getProofData(): { proofData: string; publicOutputs: unknown };
}

interface BlueprintLike {
  createProver(options: { isLocal: boolean }): {
    generateProof(
      eml: string,
      externalInputs?: { name: string; value: string }[],
    ): Promise<ProofLike>;
  };
}

export interface ZkEmailSdkLike {
  initZkEmailSdk(options?: { baseUrl?: string }): {
    getBlueprint(slug: string): Promise<BlueprintLike>;
  };
}

export interface HostedProverOptions {
  baseUrl?: string;
  /** Replace to inject a fake SDK in tests. Defaults to a lazy `import("@zk-email/sdk")`. */
  loadSdk?: () => Promise<ZkEmailSdkLike>;
}

export interface HostedProver {
  prove(
    provider: TicketProvider,
    kind: BlueprintKind,
    eml: string,
    externalInputs?: { name: string; value: string }[],
  ): Promise<HostedProof>;
}

/**
 * Adapter over ZK Email's hosted prover (`isLocal: false`). The SDK ships ~116 MB of snarkjs/wasm
 * and is not Workers-friendly, so it loads lazily and only on this proving path; DKIM verification
 * in `verifier.ts` never touches it. Blueprints must be published first (`submitDraft`) so slugs
 * resolve.
 */
export function createHostedProver(options: HostedProverOptions = {}): HostedProver {
  const loadSdk = options.loadSdk ?? (async () => await import("@zk-email/sdk"));
  return {
    async prove(provider, kind, eml, externalInputs) {
      const sdk = (await loadSdk()).initZkEmailSdk({ baseUrl: options.baseUrl });
      const blueprint = await sdk.getBlueprint(blueprintProps(provider, kind).slug ?? "");
      const proof = await blueprint
        .createProver({ isLocal: false })
        .generateProof(eml, externalInputs);
      const { proofData, publicOutputs } = proof.getProofData();
      return { proofId: proof.getId(), publicOutputs, proofData };
    },
  };
}
