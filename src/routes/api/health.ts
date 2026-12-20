import { createFileRoute } from "@tanstack/react-router";

import { getConfig, getEnv } from "../../server/env";

async function serve(): Promise<Response> {
  const env = await getEnv();
  const { chain, chainId, timerProfile, demo, staging } = getConfig(env);
  const social = [
    ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? ["google"] : []),
    ...(env.APPLE_CLIENT_ID && env.APPLE_CLIENT_SECRET ? ["apple"] : []),
  ];
  return Response.json(
    { ok: true, chain, chainId, timerProfile, demo, emailPassword: staging, social },
    { headers: { "cache-control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/health")({
  server: { handlers: { GET: serve, HEAD: serve } },
});
