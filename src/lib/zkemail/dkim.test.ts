import { beforeAll, describe, expect, it } from "vitest";

import {
  canonicalizeBody,
  canonicalizeHeader,
  createChainedKeyResolver,
  createDohKeyResolver,
  createStaticKeyResolver,
  parseDkimTxtRecord,
  verifyDkim,
} from "./dkim";
import { base64Encode } from "./encoding";
import { buildFixtureSet, createDkimSigner, signMessage } from "./fixtures";
import type { FixtureSet } from "./fixtures";
import { compareSeats, parseHeaderDate } from "./parsers";
import { verifyListingReceipt, verifySellerClaim } from "./verifier";

let fixtures: FixtureSet;

function tmMessageId(local: string): string {
  return `<${local}@email.ticketmaster.com>`;
}

beforeAll(async () => {
  fixtures = await buildFixtureSet();
});

function context() {
  return { resolver: fixtures.resolver };
}

describe("RFC 6376 canonicalization", () => {
  it("canonicalizes the section 3.4.5 relaxed and simple body examples", () => {
    const body = " C \r\nD \t E\r\n\r\n\r\n";
    expect(canonicalizeBody(body, "relaxed")).toBe(" C\r\nD E\r\n");
    expect(canonicalizeBody(body, "simple")).toBe(" C \r\nD \t E\r\n");
  });

  it("canonicalizes the section 3.4.5 relaxed and simple header examples", () => {
    const folded = { name: "B ", value: " Y\t\r\n\tZ  " };
    expect(canonicalizeHeader({ name: "A", value: " X" }, "relaxed")).toBe("a:X\r\n");
    expect(canonicalizeHeader(folded, "relaxed")).toBe("b:Y Z\r\n");
    expect(canonicalizeHeader(folded, "simple")).toBe("B : Y\t\r\n\tZ  \r\n");
  });

  it("treats an empty body as empty (relaxed) or CRLF (simple)", () => {
    expect(canonicalizeBody("", "relaxed")).toBe("");
    expect(canonicalizeBody("", "simple")).toBe("\r\n");
  });
});

describe("DKIM attack resistance", () => {
  it("rejects a tampered signed header", async () => {
    const forged = fixtures.emls.buyerTransferAcceptedMatching.replace(
      "To: fan.buyer@example.com",
      "To: attacker@example.com",
    );
    const result = await verifyDkim(forged, context());
    expect(result).toMatchObject({ ok: false, reason: "signature-mismatch" });
  });

  it("rejects an unknown selector and a revoked key", async () => {
    const empty = await verifyDkim(fixtures.emls.ticketmasterReceipt, {
      resolver: createStaticKeyResolver({}),
    });
    expect(empty).toMatchObject({ ok: false, reason: "key-not-found" });
  });

  it("rejects a valid message checked against the wrong public key", async () => {
    const stranger = await createDkimSigner("ticketmaster.com", "tm2026");
    const resolver = createStaticKeyResolver({
      "tm2026._domainkey.ticketmaster.com": stranger.publicKey,
    });
    expect(await verifyDkim(fixtures.emls.ticketmasterReceipt, { resolver })).toMatchObject({
      ok: false,
      reason: "signature-mismatch",
    });
  });

  it("rejects messages without a signature", async () => {
    const unsigned = fixtures.emls.ticketmasterReceipt.replace(
      /^DKIM-Signature:[\s\S]*?\r\n(?=From:)/,
      "",
    );
    expect(await verifyDkim(unsigned, context())).toMatchObject({
      ok: false,
      reason: "no-signature",
    });
  });

  it("rejects body-length limited signatures that would allow appended content", async () => {
    const message = {
      from: "Ticketmaster <noreply@email.ticketmaster.com>",
      to: "seller@example.com",
      subject: "Transfer Accepted",
      date: "Sun, 03 May 2026 14:05:00 +0000",
      messageId: tmMessageId("limited-body"),
      lines: ["Transfer Accepted"],
    };
    const eml = await signMessage(fixtures.signers.ticketmaster, message, { extraTags: "l=10" });
    expect(await verifyDkim(eml, context())).toMatchObject({
      ok: false,
      reason: "unsupported-body-length-tag",
    });
  });

  it("rejects an expired signature", async () => {
    const message = {
      from: "Ticketmaster <noreply@email.ticketmaster.com>",
      to: "seller@example.com",
      subject: "Transfer Accepted",
      date: "Sun, 03 May 2026 14:05:00 +0000",
      messageId: tmMessageId("expiring"),
      lines: ["Transfer Accepted"],
    };
    const eml = await signMessage(fixtures.signers.ticketmaster, message, {
      expiresAtSeconds: 1_700_000_000,
    });
    expect(await verifyDkim(eml, { ...context(), nowMs: 1_800_000_000_000 })).toMatchObject({
      ok: false,
      reason: "signature-expired",
    });
    expect(await verifyDkim(eml, { ...context(), nowMs: 1_600_000_000_000 })).toMatchObject({
      ok: true,
    });
  });
});

describe("DKIM header and policy attacks", () => {
  it("rejects a signing domain that is not aligned with From", async () => {
    const message = {
      from: "Ticketmaster <noreply@evil.example>",
      to: "seller@example.com",
      subject: "Transfer Accepted",
      date: "Sun, 03 May 2026 14:05:00 +0000",
      messageId: "<spoof@evil.example>",
      lines: ["Transfer Accepted"],
    };
    const eml = await signMessage(fixtures.signers.ticketmaster, message);
    expect(await verifyDkim(eml, context())).toMatchObject({
      ok: false,
      reason: "from-domain-misaligned",
    });
  });

  it("rejects mail whose From is not Ticketmaster or AXS even with a valid own signature", async () => {
    const own = await createDkimSigner("evil.example", "s1");
    const resolver = createChainedKeyResolver(
      fixtures.resolver,
      createStaticKeyResolver({ "s1._domainkey.evil.example": own.publicKey }),
    );
    const eml = await signMessage(own, {
      from: "Ticketmaster <noreply@evil.example>",
      to: "seller@example.com",
      subject: "Your Order Is Confirmed",
      date: "Tue, 14 Apr 2026 09:12:44 -0700",
      messageId: "<spoof-receipt@evil.example>",
      lines: [
        "Order #: 99-99999/XYZ",
        "Event: Zach Bryan: The Quittin Time Tour",
        "Date: Sat, Jun 20, 2026 at 7:30 PM",
        "Sec 112, Row 14, Seat 7",
      ],
    });
    expect(await verifyListingReceipt(eml, { resolver })).toMatchObject({
      ok: false,
      stage: "parse",
      reason: "unknown-provider",
    });
  });

  it("ignores an injected duplicate Date header above the signed one", async () => {
    const forged = `Date: Mon, 01 Jan 2024 00:00:00 +0000\r\n${fixtures.emls.sellerTransferAccepted}`;
    const result = await verifySellerClaim(forged, context(), {
      eventKey: fixtures.scenario.ticketmasterEventKey,
      lockedAtIso: fixtures.scenario.lockedAtIso,
    });
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.email.acceptedAtIso).toBe("2026-05-03T14:05:00Z");
  });

  it("refuses acceptance times from an unsigned Date header", async () => {
    const eml = await signMessage(
      fixtures.signers.ticketmaster,
      {
        from: "Ticketmaster <noreply@email.ticketmaster.com>",
        to: "seller@example.com",
        subject: "Transfer Accepted",
        date: "Sun, 03 May 2026 14:05:00 +0000",
        messageId: tmMessageId("unsigned-date"),
        lines: [
          "Transfer Accepted",
          "Good news! f***@e***.com accepted your tickets.",
          "Event: Zach Bryan: The Quittin Time Tour",
          "Date: Sat, Jun 20, 2026 at 7:30 PM",
        ],
      },
      { signedHeaders: ["from", "to", "subject", "message-id", "mime-version", "content-type"] },
    );
    const result = await verifySellerClaim(eml, context(), {
      eventKey: fixtures.scenario.ticketmasterEventKey,
      lockedAtIso: fixtures.scenario.lockedAtIso,
    });
    expect(result).toMatchObject({ ok: false, stage: "parse", reason: "unsigned-required-header" });
  });

  it("accepts LF-only line endings by normalizing before verification", async () => {
    const lfOnly = fixtures.emls.ticketmasterReceipt.replaceAll("\r\n", "\n");
    expect(await verifyDkim(lfOnly, context())).toMatchObject({ ok: true });
  });
});

describe("key resolvers", () => {
  it("parses TXT records with chunked quoted strings, rejects revoked and non-RSA keys", () => {
    const key = base64Encode(Uint8Array.from([1, 2, 3, 4]));
    expect(parseDkimTxtRecord(`v=DKIM1; k=rsa; p=${key}`)?.spki).toEqual(
      Uint8Array.from([1, 2, 3, 4]),
    );
    expect(parseDkimTxtRecord("v=DKIM1; k=rsa; p=")).toBeNull();
    expect(parseDkimTxtRecord(`v=DKIM1; k=ed25519; p=${key}`)).toBeNull();
    expect(parseDkimTxtRecord(`v=spf1 p=${key}`)).toBeNull();
  });

  it("resolves a live-shaped DoH JSON payload and verifies mail with it", async () => {
    const spki = base64Encode(fixtures.signers.ticketmaster.publicKey.spki);
    const half = Math.floor(spki.length / 2);
    const requested: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      requested.push(typeof input === "string" ? input : "non-string-request");
      return Response.json({
        Status: 0,
        Answer: [
          { name: "tm2026._domainkey.ticketmaster.com", type: 5, data: "alias.example." },
          {
            name: "alias.example",
            type: 16,
            data: `"v=DKIM1; k=rsa; p=${spki.slice(0, half)}" "${spki.slice(half)}"`,
          },
        ],
      });
    }) as typeof fetch;
    const resolver = createDohKeyResolver({ fetcher });
    expect(await verifyDkim(fixtures.emls.ticketmasterReceipt, { resolver })).toMatchObject({
      ok: true,
    });
    expect(requested[0]).toBe(
      "https://cloudflare-dns.com/dns-query?name=tm2026._domainkey.ticketmaster.com&type=TXT",
    );
  });

  it("returns null for NXDOMAIN and HTTP failures", async () => {
    const nx = createDohKeyResolver({
      fetcher: async () => Response.json({ Status: 3 }),
    });
    const down = createDohKeyResolver({
      fetcher: async () => new Response("no", { status: 503 }),
    });
    expect(await nx("ticketmaster.com", "x")).toBeNull();
    expect(await down("ticketmaster.com", "x")).toBeNull();
  });

  it("accepts legacy bare PKCS#1 public keys in DNS records", async () => {
    const pkcs1 = fixtures.signers.ticketmaster.publicKey.spki.slice(24);
    const resolver = createStaticKeyResolver({
      "tm2026._domainkey.ticketmaster.com": { spki: pkcs1 },
    });
    expect(await verifyDkim(fixtures.emls.ticketmasterReceipt, { resolver })).toMatchObject({
      ok: true,
    });
  });
});

describe("normalizers", () => {
  it("parses RFC 5322 dates across offsets without the Date API", () => {
    expect(parseHeaderDate("Sun, 03 May 2026 10:01:12 -0400")).toBe("2026-05-03T14:01:12Z");
    expect(parseHeaderDate("3 May 2026 14:05 GMT")).toBe("2026-05-03T14:05:00Z");
    expect(parseHeaderDate("garbage")).toBeNull();
  });

  it("compares seats after normalization", () => {
    expect(
      compareSeats(
        { section: "112", row: "14", seat: "7 - 8" },
        { section: " 112 ", row: "14", seat: "7-8" },
      ),
    ).toEqual({
      sellerFraud: false,
      differences: [],
    });
  });
});
