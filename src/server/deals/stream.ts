import { and, asc, eq, gt, isNull, max } from "drizzle-orm";

import type { Db } from "../../db";
import { schema } from "../../db";
import { TERMINAL_EVENT_TYPES, VISITOR_HIDDEN_EVENT_TYPES } from "../../shared/schemas";
import type { DealEventType, DealEventView, StreamMessage } from "../../shared/schemas";
import type { DealSubscriptions } from "./notify";
import { buildDealView, isoFromMs, roleOf } from "./view";
import type { Viewer } from "./view";

export const STREAM_TIMING = {
  keepaliveMs: 15_000,
  maxLifetimeMs: 600_000,
  terminalGraceMs: 30_000,
  replayLimit: 500,
} as const;

export interface DealStreamOptions {
  db: Db;
  dealId: string;
  viewer: Viewer;
  /** `Last-Event-ID` or `?after`. */
  cursor: number | null;
  subscriptions: DealSubscriptions;
  nowMs: () => Promise<number>;
  signal?: AbortSignal;
  timing?: Partial<typeof STREAM_TIMING>;
}

const encoder = new TextEncoder();

export function formatSse(message: StreamMessage): string {
  if (message.event === "stream_error")
    return `event: stream_error\ndata: ${JSON.stringify(message.data)}\n\n`;
  return `event: ${message.event}\nid: ${message.id}\ndata: ${JSON.stringify(message.data)}\n\n`;
}

async function latestSeq(db: Db, dealId: string): Promise<number> {
  const [row] = await db
    .select({ value: max(schema.dealEvents.seq) })
    .from(schema.dealEvents)
    .where(eq(schema.dealEvents.dealId, dealId));
  return row?.value ?? 0;
}

async function loadDeal(db: Db, dealId: string) {
  const [deal] = await db
    .select()
    .from(schema.deals)
    .where(and(eq(schema.deals.id, dealId), isNull(schema.deals.deletedAt)));
  return deal ?? null;
}

function toEventView(row: typeof schema.dealEvents.$inferSelect): DealEventView {
  return {
    seq: row.seq,
    type: row.type,
    occurredAt: isoFromMs(row.occurredAt.getTime()),
    actor: row.actor,
    payload: row.payload,
  };
}

/** The visitor view of a stream hides events that would leak participant details. */
export function isVisibleTo(type: DealEventType, role: string): boolean {
  return role !== "visitor" || !VISITOR_HIDDEN_EVENT_TYPES.includes(type);
}

/**
 * §4.5 SSE body: snapshot or replay first, then push on every publish. Events are never polled from
 * the database; the fan-out source signals new `seq` values.
 */
export function createDealStream(options: DealStreamOptions): ReadableStream<Uint8Array> {
  const timing = { ...STREAM_TIMING, ...options.timing };
  const { db, dealId, viewer } = options;
  let lastSeq = 0;
  let closed = false;
  let unsubscribe: (() => void) | null = null;
  const timers: ReturnType<typeof setTimeout>[] = [];
  let chain: Promise<void> = Promise.resolve();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        unsubscribe?.();
        for (const timer of timers) {
          clearTimeout(timer);
          clearInterval(timer);
        }
        controller.close();
      };
      const emit = (message: StreamMessage) => send(formatSse(message));

      const drain = async () => {
        const deal = await loadDeal(db, dealId);
        if (!deal || closed) return;
        const rows = await db
          .select()
          .from(schema.dealEvents)
          .where(and(eq(schema.dealEvents.dealId, dealId), gt(schema.dealEvents.seq, lastSeq)))
          .orderBy(asc(schema.dealEvents.seq));
        if (rows.length === 0) return;
        const view = await buildDealView(db, deal, viewer, await options.nowMs());
        for (const row of rows) {
          lastSeq = row.seq;
          if (!isVisibleTo(row.type, roleOf(deal, viewer))) continue;
          emit({
            event: "deal_event",
            id: `${row.seq}`,
            data: { event: toEventView(row), deal: view },
          });
          if (TERMINAL_EVENT_TYPES.includes(row.type))
            timers.push(setTimeout(close, timing.terminalGraceMs));
        }
      };
      const enqueueDrain = () => {
        chain = chain.then(drain).catch(() => undefined);
      };

      send("retry: 3000\n\n");
      const deal = await loadDeal(db, dealId);
      if (!deal || (!deal.openedAt && roleOf(deal, viewer) !== "seller")) {
        emit({ event: "stream_error", data: { code: "NOT_FOUND" } });
        close();
        return;
      }
      const latest = await latestSeq(db, dealId);
      const cursor = options.cursor;
      const replayable =
        cursor !== null && cursor <= latest && latest - cursor <= timing.replayLimit;
      unsubscribe = options.subscriptions.subscribe(dealId, enqueueDrain);
      if (replayable) {
        lastSeq = cursor;
        await drain();
      } else {
        lastSeq = latest;
        emit({
          event: "snapshot",
          id: `${latest}`,
          data: { deal: await buildDealView(db, deal, viewer, await options.nowMs()) },
        });
      }
      timers.push(setInterval(() => send(": keepalive\n\n"), timing.keepaliveMs));
      timers.push(setTimeout(close, timing.maxLifetimeMs));
      options.signal?.addEventListener("abort", close, { once: true });
    },
    cancel() {
      closed = true;
      unsubscribe?.();
      for (const timer of timers) {
        clearTimeout(timer);
        clearInterval(timer);
      }
    },
  });
}

export function sseResponse(stream: ReadableStream<Uint8Array>): Response {
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}
