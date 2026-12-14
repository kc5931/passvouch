import { createFileRoute } from "@tanstack/react-router";

import { buildOpenApiDocument } from "../../../orpc/openapi";
import { getConfig, getEnv } from "../../../server/env";

async function serve(): Promise<Response> {
  const { publicAppUrl } = getConfig(await getEnv());
  return Response.json(buildOpenApiDocument(publicAppUrl), {
    headers: { "cache-control": "public, max-age=300" },
  });
}

export const Route = createFileRoute("/api/openapi/$")({
  server: { handlers: { GET: serve } },
});
