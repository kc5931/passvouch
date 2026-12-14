import { canonicalizeBody, canonicalizeHeader } from "./canonicalize";
import type { RawHeader } from "./canonicalize";
import { sha256 } from "./dkim";
import { base64Decode, base64Encode, encodeQuotedPrintable, utf8Encode } from "./encoding";
import type { DkimPublicKey } from "./types";

/** RFC 6376 RSA-SHA256 signer (`c=relaxed/relaxed`) for fixtures and the testnet demo sender. */

const SIGNED_HEADER_NAMES = [
  "from",
  "to",
  "subject",
  "date",
  "message-id",
  "mime-version",
  "content-type",
];

const RSA_PARAMS = {
  name: "RSASSA-PKCS1-v1_5",
  modulusLength: 2048,
  publicExponent: Uint8Array.from([1, 0, 1]),
  hash: "SHA-256",
} as const;

export interface DkimSigner {
  domain: string;
  selector: string;
  privateKey: CryptoKey;
  publicKey: DkimPublicKey;
}

export interface MessageSpec {
  from: string;
  to: string;
  subject: string;
  date: string;
  messageId: string;
  /** Raw HTML or text lines; each becomes a `<p>` in the HTML part. */
  lines: readonly string[];
}

export interface SignOptions {
  /** Epoch seconds for `t=`. */
  signedAtSeconds?: number;
  /** Epoch seconds for `x=`. */
  expiresAtSeconds?: number;
  /** Header names listed in `h=`; defaults to the full realistic set. */
  signedHeaders?: readonly string[];
  /** Extra tag text appended before `bh=`, such as `l=10;`. */
  extraTags?: string;
}

export async function createDkimSigner(domain: string, selector: string): Promise<DkimSigner> {
  const pair = await crypto.subtle.generateKey(RSA_PARAMS, true, ["sign", "verify"]);
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  return { domain, selector, privateKey: pair.privateKey, publicKey: { spki } };
}

export interface ExportedDkimKey {
  /** Base64 PKCS#8 private key. */
  privateKeyPkcs8: string;
  /** Base64 SPKI public key (the `p=` of the DNS record). */
  publicKeySpki: string;
}

export async function exportDkimSigner(signer: DkimSigner): Promise<ExportedDkimKey> {
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", signer.privateKey));
  return {
    privateKeyPkcs8: base64Encode(pkcs8),
    publicKeySpki: base64Encode(signer.publicKey.spki),
  };
}

/** Rebuilds a signer from a PKCS#8 private key by deriving the public half through JWK. */
export async function importDkimSigner(
  domain: string,
  selector: string,
  privateKeyPkcs8: string,
): Promise<DkimSigner> {
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    base64Decode(privateKeyPkcs8),
    { name: RSA_PARAMS.name, hash: RSA_PARAMS.hash },
    true,
    ["sign"],
  );
  const { n, e } = await crypto.subtle.exportKey("jwk", privateKey);
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n, e, alg: "RS256", ext: true },
    { name: RSA_PARAMS.name, hash: RSA_PARAMS.hash },
    true,
    ["verify"],
  );
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", publicKey));
  return { domain, selector, privateKey, publicKey: { spki } };
}

function header(name: string, value: string): RawHeader {
  return { name, value: ` ${value}` };
}

function buildBody(message: MessageSpec, boundary: string): string {
  const text = message.lines.join("\r\n");
  const html = `<html><body>${message.lines.map((line) => `<p>${line}</p>`).join("\r\n")}</body></html>`;
  return [
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    encodeQuotedPrintable(text),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    encodeQuotedPrintable(html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

function foldBase64(value: string): string {
  return value.replaceAll(/(.{72})(?=.)/g, "$1\r\n\t");
}

/** Builds a multipart/alternative message and signs it with `c=relaxed/relaxed`, RSA-SHA256. */
export async function signMessage(
  signer: DkimSigner,
  message: MessageSpec,
  options: SignOptions = {},
): Promise<string> {
  const boundary = `pv_${message.messageId.replaceAll(/\W/g, "").slice(0, 16)}`;
  const body = buildBody(message, boundary);
  const headers: RawHeader[] = [
    header("From", message.from),
    header("To", message.to),
    header("Subject", message.subject),
    header("Date", message.date),
    header("Message-ID", message.messageId),
    header("MIME-Version", "1.0"),
    header("Content-Type", `multipart/alternative; boundary="${boundary}"`),
  ];
  const bodyHash = base64Encode(await sha256(utf8Encode(canonicalizeBody(body, "relaxed"))));
  const signedNames = options.signedHeaders ?? SIGNED_HEADER_NAMES;
  const tags = [
    "v=1",
    "a=rsa-sha256",
    "c=relaxed/relaxed",
    `d=${signer.domain}`,
    `s=${signer.selector}`,
    `t=${options.signedAtSeconds ?? 1_777_000_000}`,
    options.expiresAtSeconds ? `x=${options.expiresAtSeconds}` : "",
    `h=${signedNames.join(":")}`,
    options.extraTags ?? "",
    `bh=${bodyHash}`,
    "b=",
  ].filter((tag) => tag !== "");
  const unsignedValue = ` ${tags.join("; ")}`;

  let signingInput = "";
  for (const name of signedNames) {
    const found = headers.toReversed().find((candidate) => candidate.name.toLowerCase() === name);
    if (found) signingInput += canonicalizeHeader(found, "relaxed");
  }
  signingInput += canonicalizeHeader(
    { name: "DKIM-Signature", value: unsignedValue },
    "relaxed",
  ).replace(/\r\n$/, "");
  const signature = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", signer.privateKey, utf8Encode(signingInput)),
  );
  const dkimHeader = `DKIM-Signature:${unsignedValue}${foldBase64(base64Encode(signature))}`;
  const rendered = headers.map((entry) => `${entry.name}:${entry.value}`);
  return `${[dkimHeader, ...rendered].join("\r\n")}\r\n\r\n${body}`;
}
