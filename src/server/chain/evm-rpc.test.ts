import { generatePrivateKey } from "viem/accounts";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";

import { asAddress } from "./brands";
import { JsonRpcEscrowAdapter } from "./evm-rpc";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("reads the current block from the second endpoint when the primary is throttled", async () => {
  const rpcUrl = "https://primary.example";
  const secondaryRpcUrl = "https://secondary.example";
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (request: string) => {
    const url = new URL(request).origin;
    requests.push(url);
    if (url === rpcUrl) return new Response("Too Many Requests", { status: 429 });
    return Response.json({ jsonrpc: "2.0", id: 1, result: "0x2a" });
  });
  const adapter = new JsonRpcEscrowAdapter({
    chainId: 84532,
    rpcUrl,
    secondaryRpcUrl,
    escrowAddress: asAddress("0x1111111111111111111111111111111111111111"),
    tokenAddress: asAddress("0x2222222222222222222222222222222222222222"),
    deployerPrivateKey: generatePrivateKey(),
  });
  expect(await adapter.headBlock()).toBe(42n);
  expect(requests).toEqual([rpcUrl, secondaryRpcUrl]);
});

it("covers the full event range in nonoverlapping Base Sepolia windows of up to 200 blocks", async () => {
  const windows: bigint[][] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = z
      .strictObject({
        jsonrpc: z.literal("2.0"),
        id: z.number(),
        method: z.literal("eth_getLogs"),
        params: z.tuple([
          z.strictObject({
            address: z.string(),
            fromBlock: z.string(),
            toBlock: z.string(),
            topics: z.array(z.string()).optional(),
          }),
        ]),
      })
      .parse(await new Response(init.body).json());
    const [{ fromBlock, toBlock }] = body.params;
    windows.push([BigInt(fromBlock), BigInt(toBlock)]);
    return Response.json({ jsonrpc: "2.0", id: body.id, result: [] });
  });
  const adapter = new JsonRpcEscrowAdapter({
    chainId: 84532,
    rpcUrl: "https://primary.example",
    escrowAddress: asAddress("0x1111111111111111111111111111111111111111"),
    tokenAddress: asAddress("0x2222222222222222222222222222222222222222"),
    deployerPrivateKey: generatePrivateKey(),
  });
  expect(await adapter.getLogs(10n, 410n)).toEqual({ logs: [], toBlock: 410n });
  expect(windows).toEqual([
    [10n, 209n],
    [210n, 409n],
    [410n, 410n],
  ]);
});
