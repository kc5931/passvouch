import { getAuth } from "../server/auth";
import type { SessionUser } from "../server/deals/common";
import type { PassVouchEnv } from "../server/env";
import { createServices } from "../server/services";
import type { ServiceOverrides, Services } from "../server/services";

export interface RequestContext {
  services: Services;
  user: SessionUser | null;
}

export async function sessionUserOf(
  env: PassVouchEnv,
  headers: Headers,
): Promise<SessionUser | null> {
  const session = await getAuth(env).api.getSession({ headers });
  if (!session) return null;
  const { id, name, email, image } = session.user;
  return { id, name, email, image: image ?? null };
}

/** Per-request context: the service bundle plus the signed-in user, if any. */
export async function createRequestContext(
  env: PassVouchEnv,
  request: Request,
  overrides?: ServiceOverrides,
): Promise<RequestContext> {
  return {
    services: createServices(env, overrides),
    user: await sessionUserOf(env, request.headers),
  };
}
