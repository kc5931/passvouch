import { describe, expect, it } from "vitest";

import { createTestDb } from "../db/test-db";
import { stagingGuard } from "./staging";

const canonical = "https://passvouch.kapui.me";
const previous = "https://passvouch.kapui.workers.dev";

function guard(url: string, init?: RequestInit) {
  return stagingGuard(new Request(url, init), {
    DB: createTestDb().d1,
    PUBLIC_APP_URL: canonical,
  });
}

describe("staging hostname", () => {
  it.each([
    ["GET", "/t/deal?view=buyer"],
    ["HEAD", "/api/health"],
    ["GET", "//other.test/path"],
  ])("keeps old %s %s links on the canonical origin", async (method, path) => {
    const response = await guard(previous + path, { method });
    expect(response?.status).toBe(302);
    expect(response?.headers.get("Location")).toBe(canonical + path);
  });

  it("serves the canonical origin without redirecting unknown hosts", async () => {
    expect(await guard(`${canonical}/sign-in`)).toBeNull();
    expect((await guard("https://other.test/sign-in"))?.status).toBe(404);
  });

  it("never redirects writes or trusts the previous origin for authentication", async () => {
    const path = "/api/auth/sign-in/email";
    const post = { method: "POST", headers: { origin: previous } };
    expect((await guard(previous + path, post))?.status).toBe(404);
    expect((await guard(canonical + path, post))?.status).toBe(403);
  });
});
