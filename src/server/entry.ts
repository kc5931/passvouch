import handler from "@tanstack/react-start/server-entry";

import { runIndexer, sweepKeeper } from "./deals/keeper";
import type { PassVouchEnv } from "./env";
import { createServices } from "./services";
import { stagingGuard } from "./staging";

export { DealHub } from "./deals/hub";

const KEEPER_CRON = "*/5 * * * *";

async function runScheduled(controller: ScheduledController, env: PassVouchEnv): Promise<void> {
  const services = createServices(env);
  if (controller.cron === KEEPER_CRON) {
    await sweepKeeper(services);
    return;
  }
  await runIndexer(services);
}

export default {
  async fetch(request: Request, env: PassVouchEnv) {
    if (env.PASSVOUCH_STAGING !== "1") return handler.fetch(request);
    const result = (await stagingGuard(request, env)) ?? (await handler.fetch(request));
    const response = new Response(result.body, result);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("X-Frame-Options", "DENY");
    response.headers.set("Referrer-Policy", "same-origin");
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  },
  async scheduled(controller: ScheduledController, env: PassVouchEnv, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduled(controller, env));
  },
};
