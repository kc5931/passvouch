import { createFileRoute } from "@tanstack/react-router";

import { getConfig, getEnv } from "../../server/env";

async function serve(): Promise<Response> {
  const { chain, chainId, demo } = getConfig(await getEnv());
  return Response.json(
    { ok: true, chain, chainId, demo },
    { headers: { "cache-control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/health")({
  server: { handlers: { GET: serve, HEAD: serve } },
});
