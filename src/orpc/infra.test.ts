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
