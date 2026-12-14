import {
  decodeAbiParameters,
  encodeAbiParameters,
  keccak256,
  recoverTypedDataAddress,
  stringToHex,
} from "viem";
import type { PrivateKeyAccount } from "viem";

import type { VerifiedEmail } from "../../lib/zkemail/types";
import type { Hex, Hex32 } from "../../shared/canonical";
import { ZERO_HASH } from "../../shared/canonical";
import { PROOF_KIND, PROVIDER_CODES } from "./adapter";
import type { Address } from "./adapter";
import { asAddress, asHex32 } from "./brands";

/** Attested-DKIM claim encoding. */

export interface EmailClaim {
  kind: number;
  provider: number;
  eventDay: number;
  emailTimestamp: number;
  subject: Address;
  emailNullifier: Hex32;
  toEmailHash: Hex32;
  eventKeyHash: Hex32;
  seatHashes: Hex32[];
  recipientHintHash: Hex32;
  nameHintHash: Hex32;
}

export interface Attestation {
  claim: EmailClaim;
  dkimDomain: string;
  dkimPublicKeyHash: Hex32;
  expiresAt: number;
  signature: Hex;
}

const KIND_CODE = {
  listing_receipt: PROOF_KIND.ListingReceipt,
  seller_transfer_accepted: PROOF_KIND.SellerTransferAccepted,
  buyer_transfer_accepted: PROOF_KIND.BuyerTransferAccepted,
} as const;

export const ATTESTATION_TTL_SECONDS = 3600;

export function claimFromVerified(
  email: VerifiedEmail,
  subject: Address,
  seatIndex?: number,
): EmailClaim {
  const seats =
    email.kind === "listing_receipt"
      ? email.tickets.filter((ticket) => ticket.index === seatIndex)
      : email.tickets;
  return {
    kind: KIND_CODE[email.kind],
    provider: PROVIDER_CODES[email.provider],
    eventDay: email.eventDay,
    emailTimestamp: email.emailTimestamp,
    subject,
    emailNullifier: email.emailNullifier,
    toEmailHash: email.toEmailHash,
    eventKeyHash: email.eventKeyHash,
    seatHashes: seats.map((ticket) => ticket.seatHash),
    recipientHintHash: email.recipientHintHash ?? ZERO_HASH,
    nameHintHash: email.nameHintHash ?? ZERO_HASH,
  };
}

const CLAIM_COMPONENTS = [
  { name: "kind", type: "uint8" },
  { name: "provider", type: "uint8" },
  { name: "eventDay", type: "uint32" },
  { name: "emailTimestamp", type: "uint64" },
  { name: "subject", type: "address" },
  { name: "emailNullifier", type: "bytes32" },
  { name: "toEmailHash", type: "bytes32" },
  { name: "eventKeyHash", type: "bytes32" },
  { name: "seatHashes", type: "bytes32[]" },
  { name: "recipientHintHash", type: "bytes32" },
  { name: "nameHintHash", type: "bytes32" },
] as const;

const PROOF_PARAMETERS = [
  { type: "tuple", components: CLAIM_COMPONENTS },
  { type: "string" },
  { type: "bytes32" },
  { type: "uint64" },
  { type: "bytes" },
] as const;

export const ATTESTATION_TYPES = {
  EmailAttestation: [
    { name: "kind", type: "uint8" },
    { name: "provider", type: "uint8" },
    { name: "eventDay", type: "uint32" },
    { name: "emailTimestamp", type: "uint64" },
    { name: "subject", type: "address" },
    { name: "emailNullifier", type: "bytes32" },
    { name: "toEmailHash", type: "bytes32" },
    { name: "eventKeyHash", type: "bytes32" },
    { name: "seatHashes", type: "bytes32[]" },
    { name: "recipientHintHash", type: "bytes32" },
    { name: "nameHintHash", type: "bytes32" },
    { name: "dkimDomain", type: "string" },
    { name: "dkimPublicKeyHash", type: "bytes32" },
    { name: "expiresAt", type: "uint64" },
  ],
} as const;

export function attestationDomain(chainId: number, verifyingContract: Address) {
  return {
    name: "PassVouchAttestedDkimVerifier",
    version: "1",
    chainId,
    verifyingContract,
  } as const;
}

function typedMessage(
  claim: EmailClaim,
  dkimDomain: string,
  dkimPublicKeyHash: Hex32,
  expiresAt: number,
) {
  return {
    kind: claim.kind,
    provider: claim.provider,
    eventDay: claim.eventDay,
    emailTimestamp: BigInt(claim.emailTimestamp),
    subject: claim.subject,
    emailNullifier: claim.emailNullifier,
    toEmailHash: claim.toEmailHash,
    eventKeyHash: claim.eventKeyHash,
    seatHashes: claim.seatHashes,
    recipientHintHash: claim.recipientHintHash,
    nameHintHash: claim.nameHintHash,
    dkimDomain,
    dkimPublicKeyHash,
    expiresAt: BigInt(expiresAt),
  };
}

export async function signAttestation(
  attester: PrivateKeyAccount,
  chainId: number,
  verifier: Address,
  attestation: Omit<Attestation, "signature">,
): Promise<Hex> {
  return attester.signTypedData({
    domain: attestationDomain(chainId, verifier),
    types: ATTESTATION_TYPES,
    primaryType: "EmailAttestation",
    message: typedMessage(
      attestation.claim,
      attestation.dkimDomain,
      attestation.dkimPublicKeyHash,
      attestation.expiresAt,
    ),
  });
}

export function encodeProof(attestation: Attestation): Hex {
  const { claim } = attestation;
  return encodeAbiParameters(PROOF_PARAMETERS, [
    {
      ...claim,
      emailTimestamp: BigInt(claim.emailTimestamp),
    },
    attestation.dkimDomain,
    attestation.dkimPublicKeyHash,
    BigInt(attestation.expiresAt),
    attestation.signature,
  ]);
}

export function decodeProof(proof: Hex): Attestation {
  const [claim, dkimDomain, dkimPublicKeyHash, expiresAt, signature] = decodeAbiParameters(
    PROOF_PARAMETERS,
    proof,
  );
  return {
    claim: {
      kind: claim.kind,
      provider: claim.provider,
      eventDay: claim.eventDay,
      emailTimestamp: Number(claim.emailTimestamp),
      subject: asAddress(claim.subject),
      emailNullifier: asHex32(claim.emailNullifier),
      toEmailHash: asHex32(claim.toEmailHash),
      eventKeyHash: asHex32(claim.eventKeyHash),
      seatHashes: claim.seatHashes.map(asHex32),
      recipientHintHash: asHex32(claim.recipientHintHash),
      nameHintHash: asHex32(claim.nameHintHash),
    },
    dkimDomain,
    dkimPublicKeyHash: asHex32(dkimPublicKeyHash),
    expiresAt: Number(expiresAt),
    signature,
  };
}

/** `providerOf[keccak256(domain)]` allowlist equivalent (§2.2), mainnet excludes the demo sender. */
const DOMAIN_PROVIDER: Record<string, number> = {
  "ticketmaster.com": PROVIDER_CODES.ticketmaster,
  "email.ticketmaster.com": PROVIDER_CODES.ticketmaster,
  "axs.com": PROVIDER_CODES.axs,
  "email.axs.com": PROVIDER_CODES.axs,
  "demo-mail.passvouch.app": PROVIDER_CODES.demo,
};

export type VerifyOutcome =
  | { ok: true; claim: EmailClaim }
  | { ok: false; revert: string; args: unknown[] };

/**
 * Mirrors `AttestedDkimVerifier.verifyEmail`: expiry, recovered signer, domain allowlist mapped to
 * the claimed provider, and expected kind. The DKIM key registry is trusted to the attester, which
 * only signs after a real RSA verification.
 */
export async function verifyAttestation(
  proof: Hex,
  expectedKind: number,
  context: { chainId: number; verifier: Address; attester: Address; nowSeconds: number },
): Promise<VerifyOutcome> {
  let attestation: Attestation;
  try {
    attestation = decodeProof(proof);
  } catch {
    return { ok: false, revert: "InvalidProof", args: [] };
  }
  if (context.nowSeconds > attestation.expiresAt)
    return { ok: false, revert: "InvalidProof", args: [] };
  const signer = await recoverTypedDataAddress({
    domain: attestationDomain(context.chainId, context.verifier),
    types: ATTESTATION_TYPES,
    primaryType: "EmailAttestation",
    message: typedMessage(
      attestation.claim,
      attestation.dkimDomain,
      attestation.dkimPublicKeyHash,
      attestation.expiresAt,
    ),
    signature: attestation.signature,
  }).catch(() => null);
  if (!signer || signer.toLowerCase() !== context.attester.toLowerCase())
    return { ok: false, revert: "InvalidProof", args: [] };
  const mapped = DOMAIN_PROVIDER[attestation.dkimDomain];
  if (mapped === undefined)
    return { ok: false, revert: "UnknownDkimDomain", args: [attestation.dkimDomain] };
  if (mapped !== attestation.claim.provider) return { ok: false, revert: "InvalidProof", args: [] };
  if (attestation.claim.provider === PROVIDER_CODES.demo && context.chainId === 8453)
    return { ok: false, revert: "ProviderNotAllowedOnChain", args: [attestation.claim.provider] };
  if (attestation.claim.kind !== expectedKind)
    return { ok: false, revert: "ProofKindMismatch", args: [expectedKind, attestation.claim.kind] };
  return { ok: true, claim: attestation.claim };
}

/** Deterministic dev attester used when `ATTESTER_PRIVATE_KEY` is unset (simulator only). */
export function devAttesterKey(): Hex {
  return keccak256(stringToHex("PassVouch.SimAttester.v1"));
}
