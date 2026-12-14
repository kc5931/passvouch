import { Temporal } from "temporal-polyfill";
import { keccak256 } from "viem";

import {
  canonicalizeBody,
  canonicalizeHeader,
  parseMessage,
  parseTagList,
  toParsedHeaders,
  unfold,
} from "./canonicalize";
import type { ParsedMessage, RawHeader } from "./canonicalize";
import { base64Decode, base64Encode, utf8Encode } from "./encoding";
import type { DkimFailureReason, DkimKeyResolver, DkimPublicKey, DkimResult } from "./types";

export {
  canonicalizeBody,
  canonicalizeHeader,
  parseMessage,
  parseTagList,
  toParsedHeaders,
} from "./canonicalize";
export type { ParsedMessage, RawHeader } from "./canonicalize";

const MIN_RSA_BITS = 1024;

export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

function fail(reason: DkimFailureReason, detail?: string): DkimResult {
  return { ok: false, reason, detail };
}

export interface VerifyDkimOptions {
  resolver: DkimKeyResolver;
  /** When set, only signatures whose `d=` is in this lowercase list are considered. */
  allowedDomains?: readonly string[];
  /** Epoch milliseconds treated as now when checking `x=`. */
  nowMs?: number;
}

/**
 * Verifies the first `DKIM-Signature` that validates (RFC 6376, RSA-SHA256 only). Rejects `l=`
 * body-length limits, unsigned `From`, and `d=` domains not aligned with `From`.
 */
export async function verifyDkim(raw: string, options: VerifyDkimOptions): Promise<DkimResult> {
  const message = parseMessage(raw);
  const signatures = message.headers.filter(
    (header) => header.name.trim().toLowerCase() === "dkim-signature",
  );
  const results = await Promise.all(
    signatures.map((signature) => verifySignature(message, signature, options)),
  );
  const meaningful = results.filter(
    (result) => result.ok || result.reason !== "domain-not-allowed",
  );
  return (
    results.find((result) => result.ok) ??
    meaningful.at(-1) ??
    results.at(-1) ??
    fail("no-signature")
  );
}

async function verifySignature(
  message: ParsedMessage,
  signature: RawHeader,
  options: VerifyDkimOptions,
): Promise<DkimResult> {
  const tags = parseTagList(unfold(signature.value));
  const domain = tags.get("d")?.toLowerCase();
  const selector = tags.get("s");
  const bodyHash = tags.get("bh")?.replaceAll(" ", "");
  const signatureValue = tags.get("b")?.replaceAll(" ", "");
  const signedNames = tags
    .get("h")
    ?.split(":")
    .map((name) => name.trim().toLowerCase());
  if (!domain || !selector || !bodyHash || !signatureValue || !signedNames || tags.get("v") !== "1")
    return fail("malformed-signature");
  if (options.allowedDomains && !options.allowedDomains.includes(domain))
    return fail("domain-not-allowed", domain);
  if (tags.get("a")?.toLowerCase() !== "rsa-sha256")
    return fail("unsupported-algorithm", tags.get("a"));
  if (tags.has("l")) return fail("unsupported-body-length-tag");
  if (!signedNames.includes("from")) return fail("from-not-signed");
  const expiry = tags.get("x");
  const nowMs = options.nowMs ?? Temporal.Now.instant().epochMilliseconds;
  if (expiry && Number(expiry) * 1000 < nowMs) return fail("signature-expired");

  const [headerCanon = "simple", bodyCanon = "simple"] = (tags.get("c") ?? "simple/simple").split(
    "/",
  );
  const headerMode = headerCanon === "relaxed" ? "relaxed" : "simple";
  const bodyMode = bodyCanon === "relaxed" ? "relaxed" : "simple";

  const computedBodyHash = await sha256(utf8Encode(canonicalizeBody(message.body, bodyMode)));
  if (base64Encode(computedBodyHash) !== bodyHash) return fail("body-hash-mismatch");

  const { input: signingInput, signed } = buildSigningInput(
    message,
    signature,
    signedNames,
    headerMode,
  );
  const signedHeaders = toParsedHeaders(signed);
  const fromDomain = extractAddress(signedHeaders.first("from") ?? "")
    ?.split("@")[1]
    ?.toLowerCase();
  if (!fromDomain || !(fromDomain === domain || fromDomain.endsWith(`.${domain}`)))
    return fail("from-domain-misaligned", `${fromDomain ?? "none"} vs ${domain}`);

  const lookupName = `${selector}._domainkey.${domain}`;
  const key = await options.resolver(domain, selector).catch(() => "lookup-failed" as const);
  if (key === "lookup-failed") return fail("key-lookup-failed", lookupName);
  if (!key) return fail("key-not-found", lookupName);
  const imported = await importRsaKey(key);
  if (imported === "weak") return fail("key-too-weak");
  if (imported === null) return fail("key-not-found", "unparseable key");

  const signatureBytes = base64Decode(signatureValue);
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    imported.key,
    signatureBytes,
    utf8Encode(signingInput),
  );
  if (!valid) return fail("signature-mismatch");
  const timestamp = tags.get("t");
  return {
    ok: true,
    domain,
    selector,
    bodyHash,
    signature: signatureBytes,
    publicKeyHash: keccak256(imported.modulus),
    signedAt: timestamp
      ? Temporal.Instant.fromEpochMilliseconds(Number(timestamp) * 1000).toString()
      : null,
    signed: signedHeaders,
    headers: toParsedHeaders(message.headers),
    body: message.body,
  };
}

function buildSigningInput(
  message: ParsedMessage,
  signature: RawHeader,
  signedNames: readonly string[],
  mode: "relaxed" | "simple",
): { input: string; signed: RawHeader[] } {
  const cursor = new Map<string, number>();
  const signed: RawHeader[] = [];
  let input = "";
  for (const name of signedNames) {
    const candidates = message.headers.filter(
      (header) => header.name.trim().toLowerCase() === name,
    );
    const used = cursor.get(name) ?? 0;
    cursor.set(name, used + 1);
    const header = candidates[candidates.length - 1 - used];
    if (!header) continue;
    signed.push(header);
    input += canonicalizeHeader(header, mode);
  }
  const stripped: RawHeader = {
    name: signature.name,
    value: signature.value.replace(/(^|[;\s])b\s*=[^;]*/, "$1b="),
  };
  return { input: input + canonicalizeHeader(stripped, mode).replace(/\r\n$/, ""), signed };
}

export function extractAddress(headerValue: string): string | null {
  const angle = /<([^<>\s]+@[^<>\s]+)>/.exec(headerValue);
  if (angle) return angle[1]?.toLowerCase() ?? null;
  const bare = /([^\s<>"',;]+@[^\s<>"',;]+)/.exec(headerValue);
  return bare?.[1]?.toLowerCase() ?? null;
}

interface ImportedKey {
  key: CryptoKey;
  /** Big-endian RSA modulus; its keccak256 is the registry key hash. */
  modulus: Uint8Array;
}

async function importRsaKey(key: DkimPublicKey): Promise<ImportedKey | "weak" | null> {
  return (await tryImportSpki(key.spki)) ?? tryImportSpki(wrapPkcs1InSpki(key.spki));
}

async function tryImportSpki(der: Uint8Array): Promise<ImportedKey | "weak" | null> {
  try {
    const imported = await crypto.subtle.importKey(
      "spki",
      Uint8Array.from(der),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      true,
      ["verify"],
    );
    const jwk = await crypto.subtle.exportKey("jwk", imported);
    const modulus = jwk.n ? base64Decode(toStandardBase64(jwk.n)) : new Uint8Array();
    return modulus.length * 8 < MIN_RSA_BITS ? "weak" : { key: imported, modulus };
  } catch {
    return null;
  }
}

function toStandardBase64(base64Url: string): string {
  const padded = base64Url.replaceAll("-", "+").replaceAll("_", "/");
  return padded + "=".repeat((4 - (padded.length % 4)) % 4);
}

const RSA_ALGORITHM_IDENTIFIER = Uint8Array.from([
  0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
]);

function derLength(length: number): number[] {
  if (length < 0x80) return [length];
  const bytes: number[] = [];
  for (let rest = length; rest > 0; rest >>= 8) bytes.unshift(rest & 0xff);
  return [0x80 | bytes.length, ...bytes];
}

/** Wraps a bare PKCS#1 `RSAPublicKey` (older DKIM records) into SPKI so Web Crypto accepts it. */
function wrapPkcs1InSpki(pkcs1: Uint8Array): Uint8Array {
  const bitString = Uint8Array.from([0x03, ...derLength(pkcs1.length + 1), 0x00, ...pkcs1]);
  const inner = Uint8Array.from([...RSA_ALGORITHM_IDENTIFIER, ...bitString]);
  return Uint8Array.from([0x30, ...derLength(inner.length), ...inner]);
}

export function parseDkimTxtRecord(record: string): DkimPublicKey | null {
  const tags = parseTagList(record);
  if (tags.has("v") && tags.get("v") !== "DKIM1") return null;
  if (tags.has("k") && tags.get("k")?.toLowerCase() !== "rsa") return null;
  const publicKey = tags.get("p")?.replaceAll(" ", "");
  if (!publicKey) return null;
  try {
    return { spki: base64Decode(publicKey) };
  } catch {
    return null;
  }
}

/** Static keyring for tests and pinned production keys, keyed `selector._domainkey.domain`. */
export function createStaticKeyResolver(keyring: Record<string, DkimPublicKey>): DkimKeyResolver {
  return async (domain, selector) =>
    keyring[`${selector}._domainkey.${domain}`.toLowerCase()] ?? null;
}

export interface DohResolverOptions {
  endpoint?: string;
  fetcher?: typeof fetch;
}

interface DohAnswer {
  type: number;
  data: string;
}

/** Live resolver over DNS-over-HTTPS JSON (Cloudflare by default); Workers-safe, no Node DNS. */
export function createDohKeyResolver(options: DohResolverOptions = {}): DkimKeyResolver {
  const endpoint = options.endpoint ?? "https://cloudflare-dns.com/dns-query";
  const fetcher = options.fetcher ?? fetch;
  return async (domain, selector) => {
    const name = `${selector}._domainkey.${domain}`;
    const response = await fetcher(`${endpoint}?name=${encodeURIComponent(name)}&type=TXT`, {
      headers: { accept: "application/dns-json" },
    });
    if (!response.ok) return null;
    const payload: { Status?: number; Answer?: DohAnswer[] } = await response.json();
    if (payload.Status !== 0) return null;
    for (const answer of payload.Answer ?? []) {
      if (answer.type !== 16) continue;
      const chunks = [...answer.data.matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? "");
      const key = parseDkimTxtRecord(chunks.length > 0 ? chunks.join("") : answer.data);
      if (key) return key;
    }
    return null;
  };
}

/** Tries each resolver in order and returns the first key found. */
export function createChainedKeyResolver(...resolvers: DkimKeyResolver[]): DkimKeyResolver {
  return async (domain, selector) => {
    const [head, ...tail] = resolvers;
    if (!head) return null;
    return (await head(domain, selector)) ?? createChainedKeyResolver(...tail)(domain, selector);
  };
}
