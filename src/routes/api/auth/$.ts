import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { getAuth, isDemoPersona, signInDemoPersona } from "../../../server/auth";
import { getConfig, getEnv } from "../../../server/env";

const DemoPersonaBody = z.object({ persona: z.string() });
const DEMO_PERSONA_PATH = "/api/auth/demo-persona";

async function demoPersona(request: Request): Promise<Response> {
  const env = await getEnv();
  const { demo, chainId, staging } = getConfig(env);
  if (staging || !demo || chainId === 8453) return new Response("Not found", { status: 404 });
  const body = DemoPersonaBody.safeParse(await request.json().catch(() => null));
  const persona = body.success ? body.data.persona : null;
  if (!isDemoPersona(persona)) return new Response("Unknown persona", { status: 400 });
  return signInDemoPersona(env, persona, request.headers);
}

async function serve({ request }: { request: Request }): Promise<Response> {
  if (request.method === "POST" && new URL(request.url).pathname === DEMO_PERSONA_PATH)
    return demoPersona(request);
  return getAuth(await getEnv()).handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: { handlers: { GET: serve, POST: serve } },
});
