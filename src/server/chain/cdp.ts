// Coinbase REST responses are untyped JSON; operation polling is sequential on purpose
/* oxlint-disable typescript/no-unsafe-type-assertion, eslint/no-await-in-loop */
import { Temporal } from "temporal-polyfill";

import { ChainUnavailableError } from "./adapter";
import type { Address, Hex } from "./adapter";

/**
 * Coinbase CDP v2 REST client on Web Crypto (Workers-safe, no SDK). Covers owner accounts, smart
 * accounts, and `prepare-and-send` user operations with an optional paymaster.
 */

const HOST = "api.cdp.coinbase.com";
const BASE_PATH = "/platform";
const BASE_URL = `https://${HOST}${BASE_PATH}`;
const JWT_LIFETIME_SECONDS = 120;
const POLL_INTERVAL_MS = 1500;
const POLL_ATTEMPTS = 40;

const ED25519_PKCS8_PREFIX = Uint8Array.from([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
]);

export interface CdpCredentials {
  apiKeyId: string;
  apiKeySecret: string;
  walletSecret: string;
  paymasterUrl?: string;
}

export interface CdpCall {
  to: Address;
  value: bigint;
  data: Hex;
}

export class CdpError extends Error {
  constructor(
    readonly status: number,
    readonly errorType: string,
    message: string,
  ) {
    super(message);
    this.name = "CdpError";
  }
}

const encoder = new TextEncoder();

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replaceAll(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function base64UrlJson(value: unknown): string {
  return base64Url(encoder.encode(JSON.stringify(value)));
}

function randomHex(byteLength: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function pemBody(pem: string): string {
  return pem.replaceAll(/-----[A-Z ]+-----/g, "");
}

async function importApiKey(secret: string): Promise<{ alg: "EdDSA" | "ES256"; key: CryptoKey }> {
  if (secret.includes("BEGIN")) {
    const key = await crypto.subtle.importKey(
      "pkcs8",
      base64ToBytes(pemBody(secret)),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    return { alg: "ES256", key };
  }
  const raw = base64ToBytes(secret);
  const pkcs8 = new Uint8Array(ED25519_PKCS8_PREFIX.length + 32);
  pkcs8.set(ED25519_PKCS8_PREFIX);
  pkcs8.set(raw.slice(0, 32), ED25519_PKCS8_PREFIX.length);
  return {
    alg: "EdDSA",
    key: await crypto.subtle.importKey("pkcs8", pkcs8, "Ed25519", false, ["sign"]),
  };
}

async function signJwt(
  header: Record<string, unknown>,
  claims: Record<string, unknown>,
  key: CryptoKey,
  alg: "EdDSA" | "ES256",
): Promise<string> {
  const signingInput = `${base64UrlJson(header)}.${base64UrlJson(claims)}`;
  const algorithm = alg === "EdDSA" ? "Ed25519" : { name: "ECDSA", hash: "SHA-256" };
  const signature = await crypto.subtle.sign(algorithm, key, encoder.encode(signingInput));
  return `${signingInput}.${base64Url(new Uint8Array(signature))}`;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .toSorted(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, entry]) => [key, sortKeys(entry)]),
  );
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Account names allow 2 to 36 alphanumerics and hyphens, so derive one from the stable key. */
export async function cdpAccountName(prefix: string, key: string): Promise<string> {
  return `${prefix}${(await sha256Hex(key)).slice(0, 32)}`.slice(0, 36);
}

interface UserOperation {
  userOpHash: Hex;
  status: "pending" | "signed" | "broadcast" | "complete" | "dropped" | "failed";
  transactionHash?: Hex;
  receipts?: { revert?: { data?: Hex; message?: string } }[];
}

export class CdpClient {
  private apiKey: ReturnType<typeof importApiKey> | null = null;
  private walletKey: Promise<CryptoKey> | null = null;

  constructor(private readonly credentials: CdpCredentials) {}

  private loadApiKey() {
    this.apiKey ??= importApiKey(this.credentials.apiKeySecret);
    return this.apiKey;
  }

  private loadWalletKey(): Promise<CryptoKey> {
    this.walletKey ??= crypto.subtle.importKey(
      "pkcs8",
      base64ToBytes(pemBody(this.credentials.walletSecret)),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    return this.walletKey;
  }

  private async bearer(method: string, path: string): Promise<string> {
    const { alg, key } = await this.loadApiKey();
    const now = Math.floor(Temporal.Now.instant().epochMilliseconds / 1000);
    return signJwt(
      { alg, typ: "JWT", kid: this.credentials.apiKeyId, nonce: randomHex(16) },
      {
        sub: this.credentials.apiKeyId,
        iss: "cdp",
        aud: ["cdp_service"],
        nbf: now,
        exp: now + JWT_LIFETIME_SECONDS,
        uris: [`${method} ${HOST}${BASE_PATH}${path}`],
      },
      key,
      alg,
    );
  }

  private async walletAuth(method: string, path: string, body: unknown): Promise<string> {
    const now = Math.floor(Temporal.Now.instant().epochMilliseconds / 1000);
    const claims: Record<string, unknown> = {
      iat: now,
      nbf: now,
      jti: randomHex(16),
      uris: [`${method} ${HOST}${BASE_PATH}${path}`],
    };
    if (body !== undefined) claims.reqHash = await sha256Hex(JSON.stringify(sortKeys(body)));
    return signJwt({ alg: "ES256", typ: "JWT" }, claims, await this.loadWalletKey(), "ES256");
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    options: { body?: unknown; wallet?: boolean; idempotencyKey?: string } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${await this.bearer(method, path)}`,
      "content-type": "application/json",
    };
    if (options.wallet)
      headers["x-wallet-auth"] = await this.walletAuth(method, path, options.body);
    if (options.idempotencyKey) headers["x-idempotency-key"] = options.idempotencyKey;
    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    const text = await response.text();
    const json = text === "" ? {} : (JSON.parse(text) as Record<string, unknown>);
    if (response.ok) return json as T;
    if (response.status >= 500) throw new ChainUnavailableError(`CDP ${response.status}`);
    throw new CdpError(
      response.status,
      typeof json.errorType === "string" ? json.errorType : "unknown",
      typeof json.errorMessage === "string" ? json.errorMessage : text,
    );
  }

  async ensureOwner(name: string): Promise<Address> {
    const existing = await this.request<{ address: Address }>(
      "GET",
      `/v2/evm/accounts/by-name/${name}`,
    ).catch((error: unknown) => {
      if (error instanceof CdpError && error.status === 404) return null;
      throw error;
    });
    if (existing) return existing.address;
    const created = await this.request<{ address: Address }>("POST", "/v2/evm/accounts", {
      body: { name },
      wallet: true,
      idempotencyKey: crypto.randomUUID(),
    });
    return created.address;
  }

  async ensureSmartAccount(name: string, owner: Address): Promise<Address> {
    const existing = await this.request<{ address: Address }>(
      "GET",
      `/v2/evm/smart-accounts/by-name/${name}`,
    ).catch((error: unknown) => {
      if (error instanceof CdpError && error.status === 404) return null;
      throw error;
    });
    if (existing) return existing.address;
    const created = await this.request<{ address: Address }>("POST", "/v2/evm/smart-accounts", {
      body: { owners: [owner], name },
      idempotencyKey: crypto.randomUUID(),
    });
    return created.address;
  }

  /** Sends a sponsored user operation and returns the bundled transaction hash. */
  async sendCalls(
    smartAccount: Address,
    network: "base-sepolia" | "base",
    calls: CdpCall[],
  ): Promise<Hex> {
    const operation = await this.request<UserOperation>(
      "POST",
      `/v2/evm/smart-accounts/${smartAccount}/user-operations/prepare-and-send`,
      {
        body: {
          network,
          calls: calls.map((call) => ({
            to: call.to,
            value: call.value.toString(),
            data: call.data,
          })),
          ...(this.credentials.paymasterUrl ? { paymasterUrl: this.credentials.paymasterUrl } : {}),
        },
        wallet: true,
        idempotencyKey: crypto.randomUUID(),
      },
    );
    return this.waitForTransaction(smartAccount, operation.userOpHash);
  }

  private async waitForTransaction(smartAccount: Address, userOpHash: Hex): Promise<Hex> {
    for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
      const operation = await this.request<UserOperation>(
        "GET",
        `/v2/evm/smart-accounts/${smartAccount}/user-operations/${userOpHash}`,
      );
      if (operation.status === "complete" && operation.transactionHash)
        return operation.transactionHash;
      if (operation.status === "failed" || operation.status === "dropped")
        throw new CdpError(
          422,
          `user_operation_${operation.status}`,
          operation.receipts?.[0]?.revert?.message ?? "user operation failed",
        );
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
    throw new ChainUnavailableError("user operation not confirmed in time");
  }
}
