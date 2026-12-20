import type { PassVouchEnv } from "./env";

const authPaths = new Set([
  "/api/auth/sign-up/email",
  "/api/auth/sign-in/email",
  "/api/auth/get-session",
  "/api/auth/sign-out",
]);

export async function stagingGuard(request: Request, env: PassVouchEnv): Promise<Response | null> {
  const { pathname, origin, search } = new URL(request.url);
  const readOnly = request.method === "GET" || request.method === "HEAD";
  if (origin !== env.PUBLIC_APP_URL) {
    if (!readOnly || origin !== "https://passvouch.kapui.workers.dev" || !env.PUBLIC_APP_URL)
      return new Response("Not found", { status: 404 });
    const target = new URL(env.PUBLIC_APP_URL);
    target.pathname = pathname;
    target.search = search;
    return Response.redirect(target);
  }
  if (!pathname.startsWith("/api/")) return null;
  const isAuth = pathname.startsWith("/api/auth/");
  if (isAuth && !authPaths.has(pathname)) return new Response("Not found", { status: 404 });
  if (readOnly) return null;
  if (request.headers.get("origin") !== origin) return new Response("Forbidden", { status: 403 });
  if (isAuth && Number(request.headers.get("content-length")) > 8192)
    return new Response("Payload too large", { status: 413 });
  const limiter = isAuth ? env.AUTH_LIMIT : env.RPC_LIMIT;
  const key = request.headers.get("cf-connecting-ip");
  if (!key || !limiter) return new Response("Service unavailable", { status: 503 });
  const { success } = await limiter.limit({ key });
  if (!success)
    return Response.json(
      { message: "Try again in a minute." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  return null;
}
