import { QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { clearPrivateQueries, createQueryClient, keys, walletQuery } from "~/lib/queries";
import { violatesCopyRule } from "~/shared/copy-rule";

import { BaseScanLink } from "./base-scan-link";

const address = `0x${"a".repeat(40)}`;
const transactionHash = `0x${"b".repeat(64)}`;
const deal = { status: "released", viewerRole: "buyer", transactionHash } as const;

function render(props: ComponentProps<typeof BaseScanLink>, chainId = 84532) {
  const client = createQueryClient();
  client.setQueryData(keys.health, { chainId });
  return renderToStaticMarkup(
    createElement(QueryClientProvider, { client }, createElement(BaseScanLink, props)),
  );
}

describe("BaseScan links", () => {
  it("links test accounts and completed swaps without exposing internal fields in the label", () => {
    const account = render({ publicAddress: address });
    const receipt = render({ deal });
    expect(account).toContain(`href="https://sepolia.basescan.org/address/${address}"`);
    expect(receipt).toContain(`href="https://sepolia.basescan.org/tx/${transactionHash}"`);
    for (const html of [account, receipt]) {
      expect(html).toContain('target="_blank"');
      expect(html).toContain('rel="noopener noreferrer"');
      expect(html).toContain("opens in a new tab");
      expect(violatesCopyRule(html.replaceAll(/<[^>]*>/g, ""))).toBe(false);
    }
    expect(render({ deal: { ...deal, viewerRole: "seller", status: "refunded" } })).toContain(
      transactionHash,
    );
  });

  it("omits unconfirmed, unrelated, or malformed details and all other networks", () => {
    expect(render({ publicAddress: null })).toBe("");
    expect(render({ publicAddress: `${address}?other` })).toBe("");
    expect(render({ deal: { ...deal, transactionHash: null } })).toBe("");
    expect(render({ deal: { ...deal, transactionHash: address } })).toBe("");
    expect(render({ deal: { ...deal, viewerRole: "visitor" } })).toBe("");
    expect(render({ deal: { ...deal, status: "funded" } })).toBe("");
    for (const chain of [8453, 31337]) {
      expect(render({ publicAddress: address }, chain)).toBe("");
      expect(render({ deal }, chain)).toBe("");
    }
  });

  it("isolates balances by viewer and discards private links when the session changes", () => {
    const client = createQueryClient();
    const first = walletQuery("first");
    client.setQueryData(first.queryKey, {
      balanceCents: 0,
      testMode: true,
      faucet: null,
      publicAddress: address,
    });
    client.setQueryData(keys.deal("swap"), deal);
    expect(client.getQueryData(walletQuery("second").queryKey)).toBeUndefined();
    clearPrivateQueries(client);
    expect(client.getQueryData(first.queryKey)).toBeUndefined();
    expect(client.getQueryData(keys.deal("swap"))).toBeUndefined();
  });
});
