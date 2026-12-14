import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";

import type { Router } from "./router";

export type PassVouchClient = RouterClient<Router>;

/** Browser client for `/api/rpc`. Sends the session cookie with every call. */
export function createPassVouchClient(origin: string): PassVouchClient {
  const link = new RPCLink({
    url: `${origin}/api/rpc`,
    fetch: (request, init) => globalThis.fetch(request, { ...init, credentials: "include" }),
  });
  return createORPCClient(link);
}
