import { createFileRoute } from "@tanstack/react-router";

import { getDb } from "../../../db";
import { sessionUserOf } from "../../../orpc/context";
import { VIEWER_HEADER } from "../../../server/deals/hub";
import { HUB_ORIGIN, getLocalNotifier } from "../../../server/deals/notify";
import { createDealStream, sseResponse } from "../../../server/deals/stream";
import { getEnv } from "../../../server/env";
import { createServices } from "../../../server/services";
import { NanoId } from "../../../shared/schemas";

function cursorOf(request: Request, url: URL): number | null {
  const raw = request.headers.get("last-event-id") ?? url.searchParams.get("after");
  const value = Number(raw);
  return raw !== null && Number.isInteger(value) && value > 0 ? value : null;
}

async function serve({
  request,
  params,
}: {
  request: Request;
  params: { id: string };
}): Promise<Response> {
  if (!NanoId.safeParse(params.id).success) return new Response("Not found", { status: 404 });
  const env = await getEnv();
  const url = new URL(request.url);
  const viewer = (await sessionUserOf(env, request.headers))?.id ?? null;
  if (env.DEAL_HUB) {
    const stub = env.DEAL_HUB.get(env.DEAL_HUB.idFromName(params.id));
    const headers = new Headers({ [VIEWER_HEADER]: viewer ?? "" });
    const lastEventId = request.headers.get("last-event-id");
    if (lastEventId) headers.set("last-event-id", lastEventId);
    const target = new URL(`${HUB_ORIGIN}/stream`);
    target.searchParams.set("dealId", params.id);
    const after = url.searchParams.get("after");
    if (after) target.searchParams.set("after", after);
    return stub.fetch(target, { headers, signal: request.signal });
  }
  const services = createServices(env);
  return sseResponse(
    createDealStream({
      db: getDb(env.DB),
      dealId: params.id,
      viewer: { userId: viewer },
      cursor: cursorOf(request, url),
      subscriptions: getLocalNotifier(),
      nowMs: async () => (await services.runtime.adapter.now()) * 1000,
      signal: request.signal,
    }),
  );
}

export const Route = createFileRoute("/api/deals/$id/stream")({
  server: { handlers: { GET: serve } },
});
