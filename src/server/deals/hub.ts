import { DurableObject } from "cloudflare:workers";
import { eq } from "drizzle-orm";

import { schema } from "../../db";
import type { PassVouchEnv } from "../env";
import { createServices } from "../services";
import type { Services } from "../services";
import { runKeeper, nextKeeperDeadlineMs } from "./keeper";
import { LocalDealNotifier } from "./notify";
import type { DealPublisher } from "./notify";
import { createDealStream, sseResponse } from "./stream";

const DEAL_ID_KEY = "dealId";
const ATTEMPT_KEY = "attempt";

/** Header the stream route sets after authenticating; the hub is only reachable through the binding. */
export const VIEWER_HEADER = "x-pv-viewer";

/**
 * One instance per deal. Fans new `deal_events` rows out to open SSE streams and runs the keeper
 * from its alarm. All stream and keeper logic lives in `stream.ts` and `keeper.ts`.
 */
export class DealHub extends DurableObject<PassVouchEnv> {
  private readonly notifier = new LocalDealNotifier();
  private services: Services | null = null;

  private getServices(): Services {
    const fanOut: DealPublisher = {
      publish: (dealId, seq) => this.notifier.publish(dealId, seq),
    };
    this.services ??= createServices(this.env, { publisher: fanOut });
    return this.services;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/publish")
      return this.handlePublish(request);
    if (request.method === "GET" && url.pathname === "/stream")
      return this.handleStream(request, url);
    return new Response("Not found", { status: 404 });
  }

  private async handlePublish(request: Request): Promise<Response> {
    const { dealId, seq } = await request.json<{ dealId: string; seq: number }>();
    await this.ctx.storage.put(DEAL_ID_KEY, dealId);
    await this.notifier.publish(dealId, seq);
    await this.scheduleAlarm(dealId);
    return new Response(null, { status: 204 });
  }

  private handleStream(request: Request, url: URL): Response {
    const dealId = url.searchParams.get("dealId");
    if (!dealId) return new Response("Missing deal", { status: 400 });
    const after = Number(request.headers.get("last-event-id") ?? url.searchParams.get("after"));
    const services = this.getServices();
    const stream = createDealStream({
      db: services.db,
      dealId,
      viewer: { userId: request.headers.get(VIEWER_HEADER) || null },
      cursor: Number.isInteger(after) && after > 0 ? after : null,
      subscriptions: this.notifier,
      nowMs: async () => (await services.runtime.adapter.now()) * 1000,
      signal: request.signal,
    });
    return sseResponse(stream);
  }

  private async scheduleAlarm(dealId: string, retryAtMs?: number | null): Promise<void> {
    const [deal] = await this.getServices()
      .db.select()
      .from(schema.deals)
      .where(eq(schema.deals.id, dealId));
    const at = retryAtMs ?? (deal ? nextKeeperDeadlineMs(deal) : null);
    if (at === null) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    await this.ctx.storage.setAlarm(at);
  }

  async alarm(): Promise<void> {
    const dealId = await this.ctx.storage.get<string>(DEAL_ID_KEY);
    if (!dealId) return;
    const attempt = (await this.ctx.storage.get<number>(ATTEMPT_KEY)) ?? 0;
    const result = await runKeeper(this.getServices(), dealId, attempt);
    await this.ctx.storage.put(ATTEMPT_KEY, result.outcome === "retry" ? attempt + 1 : 0);
    if (result.outcome === "settled" || result.nextRunAtMs === null) {
      await this.scheduleAlarm(dealId);
      return;
    }
    await this.scheduleAlarm(dealId, result.nextRunAtMs);
  }
}
