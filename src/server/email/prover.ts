import { privateKeyToAccount } from "viem/accounts";

import type { VerifiedEmail } from "../../lib/zkemail/types";
import { PROOF_KIND } from "../chain/adapter";
import type { Address, Hex } from "../chain/adapter";
import {
  ATTESTATION_TTL_SECONDS,
  claimFromVerified,
  devAttesterKey,
  encodeProof,
  signAttestation,
} from "../chain/claim";

export type ProofKind = (typeof PROOF_KIND)[keyof typeof PROOF_KIND];

export interface ProveInput {
  verified: VerifiedEmail;
  expectedKind: ProofKind;
  subject: Address;
  seatIndex?: number;
}

export type ProveResult = { status: "ready"; proof: Hex } | { status: "pending"; jobId: string };

/** §5.4 proof encoding by verifier. */
export interface EmailProver {
  readonly verifierKind: "ATTESTED_DKIM_V1" | "ZKEMAIL_GROTH16_V1" | "SIMULATED";
  prove(input: ProveInput): Promise<ProveResult>;
}

export interface AttestedProverConfig {
  chainId: number;
  verifier: Address | (() => Promise<Address>);
  attesterKey?: Hex;
  nowSeconds: () => number;
  verifierKind?: "ATTESTED_DKIM_V1" | "SIMULATED";
}

const KIND_NAME: Partial<Record<ProofKind, string>> = {
  [PROOF_KIND.ListingReceipt]: "listing_receipt",
  [PROOF_KIND.SellerTransferAccepted]: "seller_transfer_accepted",
  [PROOF_KIND.BuyerTransferAccepted]: "buyer_transfer_accepted",
};

/**
 * Signs an EIP-712 `EmailAttestation` over an already DKIM-verified email. Used by the simulator
 * (dev attester key) and by Base Sepolia (`ATTESTER_PRIVATE_KEY`).
 */
export class AttestedDkimProver implements EmailProver {
  readonly verifierKind: "ATTESTED_DKIM_V1" | "SIMULATED";
  private readonly attester;

  constructor(private readonly config: AttestedProverConfig) {
    this.verifierKind = config.verifierKind ?? "ATTESTED_DKIM_V1";
    this.attester = privateKeyToAccount(config.attesterKey ?? devAttesterKey());
  }

  async prove(input: ProveInput): Promise<ProveResult> {
    const { verified, expectedKind, subject, seatIndex } = input;
    if (verified.kind !== KIND_NAME[expectedKind])
      throw new Error("email kind does not match the requested proof");
    const attestation = {
      claim: claimFromVerified(verified, subject, seatIndex),
      dkimDomain: verified.dkimDomain,
      dkimPublicKeyHash: verified.dkimPublicKeyHash,
      expiresAt: this.config.nowSeconds() + ATTESTATION_TTL_SECONDS,
    };
    const { verifier } = this.config;
    const signature = await signAttestation(
      this.attester,
      this.config.chainId,
      typeof verifier === "function" ? await verifier() : verifier,
      attestation,
    );
    return { status: "ready", proof: encodeProof({ ...attestation, signature }) };
  }
}
