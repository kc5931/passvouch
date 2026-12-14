import { createFileRoute } from "@tanstack/react-router";

import { handleRpc } from "../../../orpc/handler";
import { getEnv } from "../../../server/env";

async function serve({ request }: { request: Request }): Promise<Response> {
  return handleRpc(request, await getEnv());
}

export const Route = createFileRoute("/api/rpc/$")({
  server: {
    handlers: { DELETE: serve, GET: serve, PATCH: serve, POST: serve, PUT: serve },
  },
});
