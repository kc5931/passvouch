import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { blueprintProps, createHostedProver } from "./blueprints";
import type { BlueprintKind, ZkEmailSdkLike } from "./blueprints";
import { AGREED_SEAT, FIXTURE_EVENT } from "./fixtures";
import { buyerAcceptedMessage, listingReceiptMessage, sellerAcceptedMessage } from "./samples";
import { createDkimSigner, exportDkimSigner, signMessage } from "./signer";
import type { DkimSigner, MessageSpec } from "./signer";
import type { TicketProvider } from "./types";

describe("ZK Email SDK blueprints", () => {
  it("defines a blueprint per provider and email kind with public capture fields", () => {
    const receipt = blueprintProps("ticketmaster", "listing-receipt");
    expect(receipt).toMatchObject({
      slug: "passvouch/ticketmaster_listing_receipt",
      senderDomain: "email.ticketmaster.com",
      clientZkFramework: 1,
    });
    expect(receipt.emailHeaderMaxLength).toBe(1536);
    expect(receipt.decomposedRegexes.map((regex) => regex.name)).toEqual([
      "to",
      "eventName",
      "eventDate",
      "section",
      "row",
      "seat",
      "ownerName",
      "orderId",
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

const DATE = "Tue, 14 Apr 2026 09:12:44 -0700";
const AXS_EVENT = { name: "Phoebe Bridgers", dateLine: "Fri, Aug 14, 2026 at 8:00 PM" };
const AXS_SEAT = { section: "14", row: "22", seat: "5" };

interface SdkCase {
  provider: TicketProvider;
  kind: BlueprintKind;
  message: (to: string) => MessageSpec;
  expected: string[][];
}

function sdkCases(): SdkCase[] {
  return [...ticketmasterCases(), ...axsCases()];
}

function ticketmasterCases(): SdkCase[] {
  const tm = { provider: "ticketmaster" as const, date: DATE, event: FIXTURE_EVENT };
  const tmDate = ["Sat =E2=80=A2 Jun 20, 2026 =E2=80=A2 7:30 PM"];
  const tmEvent = ["Zach Bryan: The Quittin Time Tour"];
  return [
    {
      provider: "ticketmaster",
      kind: "listing-receipt",
      message: (to) =>
        listingReceiptMessage({
          ...tm,
          messageId: "a",
          to,
          ownerFirstName: "Pat",
          seats: [AGREED_SEAT],
        }),
      expected: [
        ["seller@example.com"],
        tmEvent,
        tmDate,
        ["112"],
        ["14"],
        ["7"],
        ["Pat"],
        ["41-12345/NCA"],
      ],
    },
    {
      provider: "ticketmaster",
      kind: "seller-transfer-accepted",
      message: (to) =>
        sellerAcceptedMessage({ ...tm, messageId: "b", to, maskedRecipient: "f*@example.com" }),
      expected: [["seller@example.com"], tmEvent, tmDate, ["f*@example.com"]],
    },
    {
      provider: "ticketmaster",
      kind: "buyer-transfer-accepted",
      message: (to) =>
        buyerAcceptedMessage({
          ...tm,
          messageId: "c",
          to,
          senderFirstName: "Pat S.",
          seats: [AGREED_SEAT],
        }),
      expected: [["seller@example.com"], tmEvent, tmDate, ["112"], ["14"], ["7"], ["Pat S."]],
    },
  ];
}

function axsCases(): SdkCase[] {
  const axs = { provider: "axs" as const, date: DATE, event: AXS_EVENT };
  const axsDate = ["Fri, Aug 14, 2026 at 8:00 PM"];
  return [
    {
      provider: "axs",
      kind: "listing-receipt",
      message: (to) =>
        listingReceiptMessage({
          ...axs,
          messageId: "d",
          to,
          ownerFirstName: "Pat",
          seats: [AXS_SEAT],
          orderId: "AXS-7765120934",
        }),
      expected: [
        ["seller@example.com"],
        ["Phoebe Bridgers"],
        axsDate,
        ["14"],
        ["22"],
        ["5"],
        ["Pat"],
        ["AXS-7765120934"],
      ],
    },
    {
      provider: "axs",
      kind: "seller-transfer-accepted",
      message: (to) =>
        sellerAcceptedMessage({ ...axs, messageId: "e", to, maskedRecipient: "f*@example.com" }),
      expected: [["seller@example.com"], ["Phoebe Bridgers"], axsDate, ["f*@example.com"]],
    },
    {
      provider: "axs",
      kind: "buyer-transfer-accepted",
      message: (to) =>
        buyerAcceptedMessage({
          ...axs,
          messageId: "f",
          to,
          senderFirstName: "Pat S.",
          seats: [AXS_SEAT],
        }),
      expected: [
        ["seller@example.com"],
        ["Phoebe Bridgers"],
        axsDate,
        ["14"],
        ["22"],
        ["5"],
        ["Pat S."],
      ],
    },
  ];
}

/**
 * Runs the real `@zk-email/sdk` (relayer-utils wasm) over RSA-signed fixtures. The SDK resolves
 * DKIM keys from archive.zk.email, so that single lookup is answered locally with the fixture keys.
 * The SDK requires `d=` to equal the `From:` host, so Ticketmaster fixtures sign as
 * `email.ticketmaster.com`.
 */
describe("blueprints against the real @zk-email/sdk", () => {
  const realFetch = globalThis.fetch;
  const signers = new Map<TicketProvider, DkimSigner>();
  const spki = new Map<string, string>();

  beforeAll(async () => {
    const entries = [
      ["ticketmaster", "email.ticketmaster.com"],
      ["axs", "axs.com"],
    ] as const;
    await Promise.all(
      entries.map(async ([provider, domain]) => {
        const signer = await createDkimSigner(domain, "pv-test");
        signers.set(provider, signer);
        spki.set(`${domain}/pv-test`, (await exportDkimSigner(signer)).publicKeySpki);
      }),
    );
    vi.stubGlobal("fetch", async (input: Request | string) => {
      const url = new URL(typeof input === "string" ? input : input.url);
      if (url.hostname !== "archive.zk.email") return await realFetch(input);
      const domain = url.searchParams.get("domain") ?? "";
      const selector = url.searchParams.get("selector") ?? "";
      const key = spki.get(`${domain}/${selector}`);
      const rows = key ? [{ domain, selector, value: `v=DKIM1; k=rsa; p=${key}`, id: 1 }] : [];
      const response = new Response(JSON.stringify(rows));
      Object.defineProperty(response, "url", { value: url.href });
      return response;
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  async function signed(testCase: SdkCase): Promise<string> {
    const signer = signers.get(testCase.provider);
    if (!signer) throw new Error("missing signer");
    return await signMessage(signer, testCase.message("seller@example.com"), {
      signedAtSeconds: 1_777_000_000,
    });
  }

  for (const testCase of sdkCases())
    it(`extracts ${testCase.provider} ${testCase.kind} fields with testBlueprint`, async () => {
      const sdk = await import("@zk-email/sdk");
      const props = blueprintProps(testCase.provider, testCase.kind);
      const eml = await signed(testCase);
      expect(await sdk.testBlueprint(eml, props, false)).toEqual(testCase.expected);
    }, 120_000);

  it("rejects a tampered body, a mismatched sender domain, and a missing seat line", async () => {
    const sdk = await import("@zk-email/sdk");
    const [receipt, seller] = sdkCases();
    if (!receipt || !seller) throw new Error("missing cases");
    const eml = await signed(seller);
    await expect(
      sdk.parseEmail(eml.replace(FIXTURE_EVENT.name, `${FIXTURE_EVENT.name} VIP`)),
    ).rejects.toThrow(/body hash/);
    await expect(
      sdk.testBlueprint(eml, {
        ...blueprintProps("ticketmaster", "seller-transfer-accepted"),
        senderDomain: "ticketmaster.com",
      }),
    ).rejects.toThrow(/senderDomain/);
    await expect(
      sdk.testBlueprint(eml, blueprintProps("ticketmaster", "buyer-transfer-accepted")),
    ).rejects.toThrow(/not found/);
  }, 120_000);
});
