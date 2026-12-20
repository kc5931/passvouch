// stream chunks must be read in order
/* oxlint-disable eslint/no-await-in-loop */
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { schema } from "../db";
import { createTestDb } from "../db/test-db";
import { buildFixtureSet } from "../lib/zkemail/fixtures";
import type { FixtureSet } from "../lib/zkemail/fixtures";
import { applyEscrowEvents } from "../server/deals/events";
import { runIndexer } from "../server/deals/keeper";
import { getDealHub, LocalDealNotifier } from "../server/deals/notify";
import { createDealStream } from "../server/deals/stream";
import { ConfigError, getConfig } from "../server/env";
import { buildOpenApiDocument } from "./openapi";
import {
  BUYER_TRANSFER_EMAIL,
  FIXTURE_SIGNED_AT,
  PRICE_CENTS,
  createBackend,
  emlInput,
} from "./test-harness";
import type { Backend } from "./test-harness";

let fixtures: FixtureSet;

beforeAll(async () => {
  fixtures = await buildFixtureSet(FIXTURE_SIGNED_AT);
});

async function listedDeal(backend: Backend) {
  const seller = await backend.user("Pat Seller");
  const api = backend.clientFor(seller);
  const verified = await api.deals.verifyListingEmail({
    email: emlInput(fixtures.emls.ticketmasterReceipt),
    priceCents: PRICE_CENTS,
  });
  const { deal } = await api.deals.create({
    verificationId: verified.verificationId,
    seatIndex: 0,
    priceCents: PRICE_CENTS,
  });
  return { api, deal };
}

async function fundedDeal(backend: Backend) {
  const listed = await listedDeal(backend);
  const buyerApi = backend.clientFor(await backend.user("Fan Buyer"));
  await buyerApi.wallet.claimTestnetFunds({});
  await buyerApi.deals.fund({
    dealId: listed.deal.id,
    ticketEmail: BUYER_TRANSFER_EMAIL,
    ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
  });
  return { ...listed, buyerApi };
}

async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  marker: string,
): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  while (!text.includes(marker)) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value);
  }
  return text;
}

describe("applyEscrowEvents", () => {
  it("is idempotent on (txHash, logIndex)", async () => {
    const backend = await createBackend(fixtures);
    const { deal } = await fundedDeal(backend);
    const { services } = backend;
    const before = await services.db
      .select()
      .from(schema.dealEvents)
      .where(eq(schema.dealEvents.dealId, deal.id));
    const { logs } = await services.runtime.adapter.getLogs(0n, "latest");
    const timers = await services.runtime.adapter.timerConfig();
    expect(await applyEscrowEvents(services.db, logs, { timers })).toEqual([]);
    const after = await services.db
      .select()
      .from(schema.dealEvents)
      .where(eq(schema.dealEvents.dealId, deal.id));
    expect(after).toHaveLength(before.length);
  });
});

describe("Base Sepolia explorer details", () => {
  it("returns only the signed-in user's public testnet address", async () => {
    const backend = await createBackend(fixtures);
    const owner = await backend.user("Owner");
    const other = await backend.user("Other");
    const api = backend.clientFor(owner);
    expect((await api.wallet.get({})).publicAddress).toBeNull();

    backend.services.config = getConfig({ DB: backend.testDb.d1, PASSVOUCH_CHAIN: "base-sepolia" });
    const address = `0x${"12".repeat(20)}`;
    await backend.services.db.insert(schema.wallets).values([
      { userId: other.id, chainId: 84532, address: `0x${"ab".repeat(20)}`, kind: "simulated" },
      {
        userId: owner.id,
        chainId: 84532,
        address,
        kind: "simulated",
        providerAccountRef: "private",
      },
    ]);
    const view = await api.wallet.get({});
    expect(view.publicAddress).toBe(address);
    expect(view).not.toHaveProperty("providerAccountRef");
    await expect(backend.clientFor(null).wallet.get({})).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
    backend.services.config = getConfig({ DB: backend.testDb.d1, PASSVOUCH_CHAIN: "base" });
    expect((await api.wallet.get({})).publicAddress).toBeNull();
  });

  it("shows the latest confirmed receipt only in participant views, even after a local event", async () => {
    const backend = await createBackend(fixtures);
    const { api, buyerApi, deal } = await fundedDeal(backend);
    const input = { dealId: deal.id };
    expect((await api.deals.getById(input)).transactionHash).toBeNull();
    const { db } = backend.services;
    const hash = `0x${"ab".repeat(32)}`;
    await db.update(schema.deals).set({ chainId: 84532 }).where(eq(schema.deals.id, deal.id));
    await db
      .update(schema.dealEvents)
      .set({ txHash: hash })
      .where(eq(schema.dealEvents.type, "funded"));
    const buyer = await buyerApi.deals.getById(input);
    expect(buyer.transactionHash).toBe(hash);
    expect((await api.deals.getById(input)).transactionHash).toBe(hash);
    expect((await api.deals.listMine({})).items[0]).not.toHaveProperty("transactionHash");
    const stranger = backend.clientFor(await backend.user("Visitor"));
    expect((await stranger.deals.getById(input)).transactionHash).toBeNull();
    expect((await backend.clientFor(null).deals.getById(input)).transactionHash).toBeNull();
    await db
      .update(schema.deals)
      .set({ buyerVerifiedAt: null })
      .where(eq(schema.deals.id, deal.id));
    expect((await buyerApi.deals.getById(input)).transactionHash).toBeNull();
    expect((await api.deals.getById(input)).transactionHash).toBe(hash);
    await db.update(schema.deals).set({ chainId: 8453 }).where(eq(schema.deals.id, deal.id));
    expect((await api.deals.getById(input)).transactionHash).toBeNull();
    await db.update(schema.deals).set({ chainId: 84532 }).where(eq(schema.deals.id, deal.id));
    await db.update(schema.dealEvents).set({ logIndex: null });
    expect((await api.deals.getById(input)).transactionHash).toBeNull();
    await db.update(schema.dealEvents).set({ txHash: null });
    expect((await api.deals.getById(input)).transactionHash).toBeNull();
  });
});

describe("deal stream", () => {
  it("requests Western North America for each new deal hub", () => {
    const getByName = vi.fn<DurableObjectNamespace["getByName"]>();
    getDealHub({ getByName }, "first-deal");
    expect(getByName).toHaveBeenCalledWith("first-deal", { locationHint: "wnam" });
  });

  it("opens with a retry hint and a snapshot when no cursor is given", async () => {
    const backend = await createBackend(fixtures);
    const { deal } = await listedDeal(backend);
    const controller = new AbortController();
    const stream = createDealStream({
      db: backend.services.db,
      dealId: deal.id,
      viewer: { userId: null },
      cursor: null,
      subscriptions: new LocalDealNotifier(),
      nowMs: () => backend.services.runtime.adapter.now().then((seconds) => seconds * 1000),
      signal: controller.signal,
    });
    const reader = stream.getReader();
    const text = await readUntil(reader, "event: snapshot");
    controller.abort();
    expect(text.startsWith("retry: 3000")).toBe(true);
    expect(text).toContain("event: snapshot");
  });

  it("replays missed events from a cursor, then pushes new ones", async () => {
    const backend = await createBackend(fixtures);
    const { deal, buyerApi } = await (async () => {
      const listed = await listedDeal(backend);
      const buyer = backend.clientFor(await backend.user("Fan Buyer"));
      await buyer.wallet.claimTestnetFunds({});
      return { ...listed, buyerApi: buyer };
    })();
    const notifier = new LocalDealNotifier();
    const controller = new AbortController();
    const stream = createDealStream({
      db: backend.services.db,
      dealId: deal.id,
      viewer: { userId: null },
      cursor: 0,
      subscriptions: notifier,
      nowMs: () => backend.services.runtime.adapter.now().then((seconds) => seconds * 1000),
      signal: controller.signal,
    });
    const reader = stream.getReader();
    const replay = await readUntil(reader, '"type":"opened"');
    expect(replay).toContain("event: deal_event");
    expect(replay).not.toContain("event: snapshot");

    await buyerApi.deals.fund({
      dealId: deal.id,
      ticketEmail: BUYER_TRANSFER_EMAIL,
      ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
    });
    const latest = backend.publisher.published.at(-1);
    expect(latest?.dealId).toBe(deal.id);
    await notifier.publish(deal.id, latest?.seq ?? 0);
    const pushed = await readUntil(reader, '"type":"funded"');
    controller.abort();
    expect(pushed).toContain('"type":"funded"');
  });
});

describe("indexer", () => {
  it("seeds the cursor, then advances it without re-applying events", async () => {
    const backend = await createBackend(fixtures);
    const { deal } = await fundedDeal(backend);
    const services = {
      ...backend.services,
      runtime: { ...backend.services.runtime, simulator: null },
    };
    expect(await runIndexer(services)).toEqual({ applied: 0 });
    const [seeded] = await services.db.select().from(schema.chainSyncCursors);
    expect(seeded).toBeDefined();

    for (let claim = 0; claim < 3; claim += 1)
      await backend.clientFor(await backend.user(`Extra ${claim}`)).wallet.claimTestnetFunds({});
    expect(await runIndexer(services)).toEqual({ applied: 0 });
    const [advanced] = await services.db.select().from(schema.chainSyncCursors);
    expect(advanced?.lastProcessedBlock).toBeGreaterThan(seeded?.lastProcessedBlock ?? 0);

    const events = await services.db
      .select()
      .from(schema.dealEvents)
      .where(eq(schema.dealEvents.dealId, deal.id));
    expect(events.length).toBeGreaterThan(0);
  });
});

describe("config", () => {
  it("defaults to the simulator with demo timers and demo mode", () => {
    const config = getConfig({ DB: createTestDb().d1 });
    expect(config).toMatchObject({
      chain: "simulator",
      publicAppUrl: "https://passvouch.localhost",
      chainId: 31337,
      timerProfile: "demo",
      demo: true,
    });
  });

  it("uses standard timers and no demo mode on Base Sepolia", () => {
    const config = getConfig({ DB: createTestDb().d1, PASSVOUCH_CHAIN: "base-sepolia" });
    expect(config).toMatchObject({ chainId: 84532, timerProfile: "standard", demo: false });
  });

  it("refuses demo timers and demo mode on Base mainnet", () => {
    const env = { DB: createTestDb().d1, PASSVOUCH_CHAIN: "base" };
    expect(() => getConfig({ ...env, PASSVOUCH_TIMER_PROFILE: "demo" })).toThrow(ConfigError);
    expect(() => getConfig({ ...env, PASSVOUCH_DEMO: "1" })).toThrow(ConfigError);
    expect(() => getConfig({ ...env, PASSVOUCH_CHAIN: "nope" })).toThrow(/PASSVOUCH_CHAIN/);
  });
});

const OpenApiPaths = z.object({ paths: z.record(z.string(), z.unknown()) });

describe("OpenAPI document", () => {
  it("describes all 18 procedures as OpenAPI 3.1", () => {
    const document = buildOpenApiDocument("https://example.test");
    expect(document.openapi).toBe("3.1.0");
    expect(Object.keys(OpenApiPaths.parse(document).paths)).toHaveLength(18);
  });
});
