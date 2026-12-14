import handler from "@tanstack/react-start/server-entry";

import { runIndexer, sweepKeeper } from "./deals/keeper";
import type { PassVouchEnv } from "./env";
import { createServices } from "./services";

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
  fetch: handler.fetch,
  async scheduled(controller: ScheduledController, env: PassVouchEnv, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduled(controller, env));
  },
};
