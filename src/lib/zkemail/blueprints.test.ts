import { describe, expect, it } from "vitest";

import { blueprintProps, createHostedProver } from "./blueprints";
import type { ZkEmailSdkLike } from "./blueprints";

describe("ZK Email SDK blueprints", () => {
  it("defines a blueprint per provider and email kind with public capture fields", () => {
    const receipt = blueprintProps("ticketmaster", "listing-receipt");
    expect(receipt).toMatchObject({
      slug: "passvouch/ticketmaster_listing_receipt",
      senderDomain: "ticketmaster.com",
      clientZkFramework: 1,
    });
    expect(receipt.decomposedRegexes.map((regex) => regex.name)).toEqual([
      "orderId",
      "eventName",
      "eventDate",
      "section",
      "row",
      "seat",
    ]);
    for (const regex of receipt.decomposedRegexes)
      expect(regex.parts.filter((part) => part.isPublic)).toHaveLength(1);
    expect(blueprintProps("axs", "buyer-transfer-accepted").senderDomain).toBe("axs.com");
  });

  it("drives the hosted prover through a lazily loaded SDK", async () => {
    const calls: string[] = [];
    const sdk: ZkEmailSdkLike = {
      initZkEmailSdk: () => ({
        getBlueprint: async (slug) => {
          calls.push(`blueprint:${slug}`);
          return {
            createProver: ({ isLocal }) => {
              calls.push(`prover:local=${isLocal}`);
              return {
                generateProof: async (eml) => {
                  calls.push(`proof:${eml.length}`);
                  return {
                    getId: () => "proof-1",
                    getProofData: () => ({ proofData: "0xabc", publicOutputs: ["1"] }),
                  };
                },
              };
            },
          };
        },
      }),
    };
    const prover = createHostedProver({ loadSdk: async () => sdk });
    const proof = await prover.prove("axs", "listing-receipt", "eml-text");
    expect(proof).toEqual({ proofId: "proof-1", publicOutputs: ["1"], proofData: "0xabc" });
    expect(calls).toEqual([
      "blueprint:passvouch/axs_listing_receipt",
      "prover:local=false",
      "proof:8",
    ]);
  });

  it("loads the real @zk-email/sdk and builds a blueprint without network access", async () => {
    const sdk = await import("@zk-email/sdk");
    const blueprint = sdk
      .initZkEmailSdk({})
      .createBlueprint(blueprintProps("ticketmaster", "listing-receipt"));
    expect(typeof blueprint.createProver).toBe("function");
  }, 60_000);
});
