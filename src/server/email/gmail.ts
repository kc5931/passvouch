import { and, eq } from "drizzle-orm";
import { Temporal } from "temporal-polyfill";

import type { Db } from "../../db";
import { schema } from "../../db";
import type { EmailKindName } from "../../lib/zkemail/types";
import { AppError } from "../app-error";
import type { PassVouchEnv } from "../env";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const MAX_CANDIDATES = 20;
const REFRESH_SKEW_MS = 60_000;

export interface GmailCandidate {
  messageId: string;
  subject: string;
  fromName: string;
  receivedAt: string;
  provider: "ticketmaster" | "axs";
}

export interface GmailClient {
  listCandidates(accessToken: string, kind: EmailKindName): Promise<GmailCandidate[]>;
  /** The original RFC 822 message, or `null` when Gmail does not know the id. */
  fetchRaw(accessToken: string, messageId: string): Promise<string | null>;
}

const QUERIES: Record<EmailKindName, string> = {
  listing_receipt:
    "from:(ticketmaster.com OR axs.com) subject:(order OR confirmation OR confirmed OR tickets)",
  seller_transfer_accepted: "from:(ticketmaster.com OR axs.com) subject:(accepted)",
  buyer_transfer_accepted: "from:(ticketmaster.com OR axs.com) subject:(accepted)",
};

function providerOf(from: string): GmailCandidate["provider"] | null {
  const lower = from.toLowerCase();
  if (lower.includes("ticketmaster.com")) return "ticketmaster";
  if (lower.includes("axs.com")) return "axs";
  return null;
}

function displayName(from: string): string {
  const match = /^\s*"?([^"<]*?)"?\s*</.exec(from);
  return (match?.[1] ?? from).trim().slice(0, 200);
}

function decodeBase64Url(value: string): string {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder("utf-8").decode(bytes);
}

interface GmailMessageMeta {
  id: string;
  internalDate?: string;
  payload?: { headers?: { name: string; value: string }[] };
}

export function createGmailClient(options: { fetcher: typeof fetch }): GmailClient {
  const call = async (accessToken: string, path: string) =>
    options.fetcher(`${GMAIL_API}${path}`, { headers: { authorization: `Bearer ${accessToken}` } });

  return {
    async listCandidates(accessToken, kind) {
      const query = new URLSearchParams({ q: QUERIES[kind], maxResults: String(MAX_CANDIDATES) });
      const list = await call(accessToken, `/messages?${query}`);
      if (!list.ok) throw new AppError("SERVICE_UNAVAILABLE", { retryAt: null });
      const { messages = [] } = await list.json<{ messages?: { id: string }[] }>();
      const metas = await Promise.all(
        messages.slice(0, MAX_CANDIDATES).map(async ({ id }) => {
          const response = await call(
            accessToken,
            `/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`,
          );
          return response.ok ? await response.json<GmailMessageMeta>() : null;
        }),
      );
      const items: GmailCandidate[] = [];
      for (const meta of metas) {
        if (!meta) continue;
        const header = (name: string) =>
          meta.payload?.headers?.find((entry) => entry.name.toLowerCase() === name)?.value ?? "";
        const provider = providerOf(header("from"));
        if (!provider) continue;
        items.push({
          messageId: meta.id,
          subject: header("subject").slice(0, 300),
          fromName: displayName(header("from")),
          receivedAt: Temporal.Instant.fromEpochMilliseconds(
            Number(meta.internalDate ?? 0),
          ).toString({
            fractionalSecondDigits: 0,
          }),
          provider,
        });
      }
      return items;
    },
    async fetchRaw(accessToken, messageId) {
      const response = await call(accessToken, `/messages/${messageId}?format=raw`);
      if (response.status === 404) return null;
      if (!response.ok) throw new AppError("SERVICE_UNAVAILABLE", { retryAt: null });
      const { raw } = await response.json<{ raw?: string }>();
      return raw ? decodeBase64Url(raw) : null;
    },
  };
}

interface TokenServices {
  db: Db;
  env: PassVouchEnv;
  now: () => number;
  fetcher?: typeof fetch;
}

/** The user's Gmail access token (refreshing when stale), or `null` when Gmail is not connected. */
export async function getGmailAccessToken(
  services: TokenServices,
  userId: string,
): Promise<string | null> {
  const [row] = await services.db
    .select()
    .from(schema.account)
    .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, "google")));
  if (!row?.scope?.split(/[\s,]+/).includes(GMAIL_SCOPE)) return null;
  const expiresAt = row.accessTokenExpiresAt?.getTime() ?? 0;
  if (row.accessToken && expiresAt - REFRESH_SKEW_MS > services.now()) return row.accessToken;
  if (!row.refreshToken || !services.env.GOOGLE_CLIENT_ID || !services.env.GOOGLE_CLIENT_SECRET)
    return null;
  const response = await (services.fetcher ?? fetch)(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: services.env.GOOGLE_CLIENT_ID,
      client_secret: services.env.GOOGLE_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: row.refreshToken,
    }),
  });
  if (!response.ok) return null;
  const token = await response.json<{ access_token: string; expires_in: number }>();
  await services.db
    .update(schema.account)
    .set({
      accessToken: token.access_token,
      accessTokenExpiresAt: new Date(services.now() + token.expires_in * 1000),
    })
    .where(eq(schema.account.id, row.id));
  return token.access_token;
}

export async function isGmailConnected(db: Db, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ scope: schema.account.scope })
    .from(schema.account)
    .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, "google")));
  return row?.scope?.split(/[\s,]+/).includes(GMAIL_SCOPE) ?? false;
}
