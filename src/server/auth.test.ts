import { describe, expect, it } from "vitest";

import { createTestDb } from "../db/test-db";
import { createRequestContext, sessionUserOf } from "../orpc/context";
import { DEMO_PERSONAS, isDemoPersona, signInDemoPersona } from "./auth";
import type { PassVouchEnv } from "./env";

function sessionCookie(response: Response): string {
  const cookies = response.headers.getSetCookie();
  const session = cookies.find((cookie) => cookie.startsWith("__Secure-pv.session_token="));
  if (!session) throw new Error("Missing secure PassVouch session cookie");
  expect(session).toMatch(/; Secure(;|$)/);
  expect(session).toContain("; HttpOnly");
  return session.split(";")[0] ?? "";
}

describe("demo persona sign-in", () => {
  it("recognises only the two personas", () => {
    expect(isDemoPersona("seller")).toBe(true);
    expect(isDemoPersona("buyer")).toBe(true);
    expect(isDemoPersona("admin")).toBe(false);
    expect(isDemoPersona(undefined)).toBe(false);
  });

  it("signs the persona in with a pv-prefixed session cookie that resolves to the same user", async () => {
    const env: PassVouchEnv = { DB: createTestDb().d1 };
    const first = await signInDemoPersona(env, "seller", new Headers());
    expect(first.ok).toBe(true);
    const cookie = sessionCookie(first);

    const user = await sessionUserOf(env, new Headers({ cookie }));
    expect(user).toMatchObject({
      name: DEMO_PERSONAS.seller.name,
      email: DEMO_PERSONAS.seller.email,
    });

    const again = await signInDemoPersona(env, "seller", new Headers());
    const sameUser = await sessionUserOf(env, new Headers({ cookie: sessionCookie(again) }));
    expect(sameUser?.id).toBe(user?.id);
  });

  it("builds a request context without a session when there is no cookie", async () => {
    const env: PassVouchEnv = { DB: createTestDb().d1 };
    const context = await createRequestContext(
      env,
      new Request("https://example.test/api/rpc/auth/me"),
    );
    expect(context.user).toBeNull();
  });
});

describe("personal staging accounts", () => {
  const origin = "https://passvouch.test";
  function staging(): PassVouchEnv {
    return {
      DB: createTestDb().d1,
      PUBLIC_APP_URL: origin,
      PASSVOUCH_CHAIN: "base-sepolia",
      PASSVOUCH_DEMO: "1",
      PASSVOUCH_STAGING: "1",
      BETTER_AUTH_SECRET: crypto.randomUUID(),
    };
  }
  it("keeps personal accounts separate from shared demo sessions", async () => {
    const env = staging();
    await expect(signInDemoPersona(env, "buyer", new Headers())).rejects.toThrow("disabled");
    const { getAuth } = await import("./auth");
    const credentials = { email: "test@example.com", password: crypto.randomUUID() };
    const auth = getAuth(env);
    const created = await auth.api.signUpEmail({
      body: { name: "Test fan", ...credentials },
      asResponse: true,
    });
    const first = await sessionUserOf(env, new Headers({ cookie: sessionCookie(created) }));
    expect(first?.email).toBe(credentials.email);
    const login = await auth.api.signInEmail({ body: credentials, asResponse: true });
    const second = await sessionUserOf(env, new Headers({ cookie: sessionCookie(login) }));
    expect(second?.id).toBe(first?.id);
  });
  it("denies shared persona and cross-origin signups before any database write", async () => {
    const { stagingGuard } = await import("./staging");
    const env = staging();
    const attempt = (path: string) =>
      stagingGuard(
        new Request(`${origin}/api/auth/${path}`, {
          method: "POST",
          headers: { origin: "https://other.test" },
        }),
        env,
      );
    expect((await attempt("demo-persona"))?.status).toBe(404);
    expect((await attempt("sign-up/email"))?.status).toBe(403);
  });
});
