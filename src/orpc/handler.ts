import { ORPCError, onError } from "@orpc/server";
import { BodyLimitPlugin, RPCHandler } from "@orpc/server/fetch";

import type { PassVouchEnv } from "../server/env";
import type { ServiceOverrides } from "../server/services";
import { createRequestContext } from "./context";
import type { RequestContext } from "./context";
import { router } from "./router";

export const RPC_PREFIX = "/api/rpc";
const MAX_BODY_BYTES = 2_500_000;

let handler: RPCHandler<RequestContext> | null = null;

function getHandler(): RPCHandler<RequestContext> {
  handler ??= new RPCHandler<RequestContext>(router, {
    plugins: [new BodyLimitPlugin({ maxBodySize: MAX_BODY_BYTES })],
    interceptors: [
      onError((error) => {
        if (error instanceof ORPCError && error.status < 500) return;
        console.error("rpc error", error);
      }),
    ],
  });
  return handler;
}

/** Serves one `/api/rpc/*` request. */
export async function handleRpc(
  request: Request,
  env: PassVouchEnv,
  overrides?: ServiceOverrides,
): Promise<Response> {
  const { matched, response } = await getHandler().handle(request, {
    prefix: RPC_PREFIX,
    context: await createRequestContext(env, request, overrides),
  });
  return matched ? response : new Response("Not found", { status: 404 });
}
