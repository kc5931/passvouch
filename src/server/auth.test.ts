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
