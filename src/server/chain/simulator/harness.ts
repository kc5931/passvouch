import { createTestDb } from "../../../db/test-db";
import type { TestDb } from "../../../db/test-db";
import { buildFixtureSet } from "../../../lib/zkemail/fixtures";
import type { FixtureSet } from "../../../lib/zkemail/fixtures";
import type { EmailKindName, VerifiedEmail } from "../../../lib/zkemail/types";
import { verifyEmail } from "../../../lib/zkemail/verifier";
import { AttestedDkimProver } from "../../email/prover";
import type { ProofKind } from "../../email/prover";
import { PROOF_KIND } from "../adapter";
import type { Actor, Hex } from "../adapter";
import { asUserId } from "../brands";
import { LocalSimulatorEscrowAdapter, ManualSimClock, simWalletAddress } from "./adapter";

/** Test-only: fixtures, migrated in-memory D1, simulator, and a prover bound to one manual clock. */

export const FIXTURE_SIGNED_AT = 1_777_000_000;

export interface SimHarness {
  fixtures: FixtureSet;
  testDb: TestDb;
  clock: ManualSimClock;
  adapter: LocalSimulatorEscrowAdapter;
  prover: AttestedDkimProver;
  actor(name: string): Actor;
  verified(raw: string, kind: EmailKindName): Promise<VerifiedEmail>;
  proof(raw: string, kind: EmailKindName, actor: Actor, seatIndex?: number): Promise<Hex>;
}

const PROOF_KIND_OF: Record<EmailKindName, ProofKind> = {
  listing_receipt: PROOF_KIND.ListingReceipt,
  seller_transfer_accepted: PROOF_KIND.SellerTransferAccepted,
  buyer_transfer_accepted: PROOF_KIND.BuyerTransferAccepted,
};

export async function createSimHarness(startOffsetSeconds = 10): Promise<SimHarness> {
  const fixtures = await buildFixtureSet(FIXTURE_SIGNED_AT);
  const testDb = createTestDb();
  const clock = new ManualSimClock(FIXTURE_SIGNED_AT + startOffsetSeconds);
  const adapter = new LocalSimulatorEscrowAdapter({ db: testDb.db, clock });
  const prover = new AttestedDkimProver({
    chainId: adapter.chainId,
    verifier: adapter.escrowAddress,
    nowSeconds: () => clock.now(),
    verifierKind: "SIMULATED",
  });
  const verified = async (raw: string, kind: EmailKindName) => {
    const result = await verifyEmail(
      raw,
      { resolver: fixtures.resolver, allowDemo: true, nowMs: clock.now() * 1000 },
      kind,
    );
    if (!result.ok) throw new Error(`fixture failed verification: ${JSON.stringify(result)}`);
    return result.email;
  };
  return {
    fixtures,
    testDb,
    clock,
    adapter,
    prover,
    actor: (name) => ({ userId: asUserId(name), address: simWalletAddress(name) }),
    verified,
    async proof(raw, kind, actor, seatIndex) {
      const result = await prover.prove({
        verified: await verified(raw, kind),
        expectedKind: PROOF_KIND_OF[kind],
        subject: actor.address,
        seatIndex,
      });
      if (result.status !== "ready") throw new Error("proof pending");
      return result.proof;
    },
  };
}
