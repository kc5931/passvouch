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

const SENDER_DOMAIN: Record<TicketProvider, string> = {
  ticketmaster: "ticketmaster.com",
  axs: "axs.com",
};

const EMAIL_QUERY_SUBJECT: Record<BlueprintKind, string> = {
  "listing-receipt": "order",
  "seller-transfer-accepted": "transfer accepted",
  "buyer-transfer-accepted": "you accepted",
};

function bodyField(
  name: string,
  label: string,
  maxLength: number,
  value = "[^\\r\\n]+",
): DecomposedRegex {
  return {
    name,
    location: "body",
    maxLength,
    parts: [
      { isPublic: false, regexDef: label },
      { isPublic: true, regexDef: value },
    ],
  };
}

const EVENT_FIELDS: DecomposedRegex[] = [
  bodyField("eventName", "Event: ", 96),
  bodyField("eventDate", "Date: ", 48),
];

const SEAT_FIELDS: DecomposedRegex[] = [
  bodyField("section", "Sec(tion)?[.: ]+", 8, "[A-Za-z0-9]+"),
  bodyField("row", "Row[.: ]+", 8, "[A-Za-z0-9]+"),
  bodyField("seat", "Seats?[.: ]+", 12, "[0-9][0-9,\\- ]*"),
];

const FIELDS: Record<BlueprintKind, DecomposedRegex[]> = {
  "listing-receipt": [
    bodyField(
      "orderId",
      "(Order|Confirmation) *(#|No\\.?|Number):? *",
      24,
      "[A-Z0-9][A-Z0-9/\\-]+",
    ),
    ...EVENT_FIELDS,
    ...SEAT_FIELDS,
  ],
  "seller-transfer-accepted": [...EVENT_FIELDS],
  "buyer-transfer-accepted": [...EVENT_FIELDS, ...SEAT_FIELDS],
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
