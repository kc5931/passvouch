import { eq } from "drizzle-orm";
import { Temporal } from "temporal-polyfill";
import type { z } from "zod";

import { isUniqueViolation, schema } from "../../db";
import type { EmailVerificationRow } from "../../db/schema";
import type { EmailKindName, VerifiedEmail, VerifyFailure } from "../../lib/zkemail/types";
import { verifyEmail } from "../../lib/zkemail/verifier";
import type { Hex32, ProviderName } from "../../shared/canonical";
import { MAX_EML_BYTES } from "../../shared/limits";
import type { EmailInput } from "../../shared/schemas";
import { AppError } from "../app-error";
import { chainNowMs } from "../services";
import type { Services } from "../services";
import { loadDemoSample } from "./demo-generator";
import { getGmailAccessToken } from "./gmail";

export type EmailInputT = z.infer<typeof EmailInput>;

export const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

const PROVIDER_NAME: Record<EmailVerificationRow["provider"], ProviderName> = {
  ticketmaster: "TICKETMASTER",
  axs: "AXS",
  demo: "DEMO",
};

const SOURCE_COLUMN = { eml: "eml_upload", gmail: "gmail", demo: "demo_generator" } as const;

async function readRaw(services: Services, userId: string, input: EmailInputT): Promise<string> {
  if (services.config.staging && input.source !== "demo")
    throw new AppError("EMAIL_PROVIDER_UNSUPPORTED");
  if (input.source === "eml") {
    if (input.file.size === 0 || input.file.size > MAX_EML_BYTES)
      throw new AppError("EMAIL_UNREADABLE");
    return input.file.text();
  }
  if (input.source === "demo") {
    if (!services.config.demo) throw new AppError("NOT_FOUND");
    const raw = await loadDemoSample(services.kv, userId, input.sampleId);
    if (!raw) throw new AppError("EMAIL_UNREADABLE");
    return raw;
  }
  const token = await getGmailAccessToken(
    { db: services.db, env: services.env, now: () => Temporal.Now.instant().epochMilliseconds },
    userId,
  );
  if (!token) throw new AppError("GMAIL_NOT_CONNECTED");
  const raw = await services.gmail.fetchRaw(token, input.messageId);
  if (!raw) throw new AppError("GMAIL_MESSAGE_NOT_FOUND");
  return raw;
}

/** Maps a harness failure to the API error that tells the user what to do next. */
export function failureToError(failure: VerifyFailure, expected: EmailKindName): AppError {
  if (failure.stage === "dkim") {
    if (failure.reason === "domain-not-allowed") return new AppError("EMAIL_PROVIDER_UNSUPPORTED");
    if (failure.reason === "key-lookup-failed")
      return new AppError("SERVICE_UNAVAILABLE", { retryAt: null });
    return new AppError("EMAIL_SIGNATURE_INVALID");
  }
  switch (failure.reason) {
    case "unknown-provider":
      return new AppError("EMAIL_PROVIDER_UNSUPPORTED");
    case "wrong-email-kind":
      return new AppError("EMAIL_KIND_MISMATCH", {
        expected: failure.expected ?? expected,
        detected: failure.detected ?? null,
      });
    case "ticket-unsupported":
      return new AppError("EMAIL_TICKET_UNSUPPORTED");
    default:
      return new AppError("EMAIL_UNREADABLE");
  }
}

export function rowToVerified(row: EmailVerificationRow): VerifiedEmail {
  return {
    kind: row.kind,
    provider: row.provider,
    providerName: PROVIDER_NAME[row.provider],
    dkimDomain: row.dkimDomain,
    dkimSelector: row.dkimSelector,
    dkimPublicKeyHash: row.dkimPublicKeyHash,
    rawSha256: row.rawSha256,
    emailNullifier: row.emailNullifier,
    emailTimestamp: Math.floor(row.emailTimestamp.getTime() / 1000),
    toEmailHash: row.toEmailHash,
    eventNameDisplay: row.eventNameDisplay,
    eventNameCanonical: row.eventNameCanonical,
    eventDate: row.eventDate,
    eventDay: row.eventDay,
    venueDisplay: row.venueDisplay,
    eventKeyHash: row.eventKeyHash,
    tickets: row.tickets.map((ticket) => ({
      ...ticket,
      seatHash: ticket.seatHash,
    })),
    recipientHintHash: row.recipientHintHash,
    nameHintHash: row.nameHintHash,
  };
}

async function findByNullifier(services: Services, nullifier: Hex32) {
  const [row] = await services.db
    .select()
    .from(schema.emailVerifications)
    .where(eq(schema.emailVerifications.emailNullifier, nullifier));
  return row ?? null;
}

async function reuseOrReject(
  services: Services,
  existing: EmailVerificationRow,
  userId: string,
  kind: EmailKindName,
  nowMs: number,
): Promise<EmailVerificationRow> {
  if (existing.userId !== userId || existing.kind !== kind)
    throw new AppError("EMAIL_ALREADY_USED");
  if (existing.expiresAt.getTime() > nowMs) return existing;
  const expiresAt = new Date(nowMs + VERIFICATION_TTL_MS);
  await services.db
    .update(schema.emailVerifications)
    .set({ expiresAt })
    .where(eq(schema.emailVerifications.id, existing.id));
  return { ...existing, expiresAt };
}

export interface IngestedEmail {
  row: EmailVerificationRow;
  email: VerifiedEmail;
}

/**
 * Reads, DKIM-verifies, classifies and stores one email for `userId`. Re-uploading the same email
 * returns the stored row; another user submitting it gets `EMAIL_ALREADY_USED`.
 */
export async function ingestEmail(
  services: Services,
  userId: string,
  input: EmailInputT,
  expectedKind: EmailKindName,
): Promise<IngestedEmail> {
  const raw = await readRaw(services, userId, input);
  const nowMs = await chainNowMs(services);
  const result = await verifyEmail(
    raw,
    { resolver: services.resolver, allowDemo: services.config.demo, nowMs },
    expectedKind,
  );
  if (!result.ok) throw failureToError(result, expectedKind);
  const { email } = result;
  const existing = await findByNullifier(services, email.emailNullifier);
  if (existing)
    return { row: await reuseOrReject(services, existing, userId, expectedKind, nowMs), email };
  try {
    const [row] = await services.db
      .insert(schema.emailVerifications)
      .values({
        userId,
        kind: email.kind,
        source: SOURCE_COLUMN[input.source],
        provider: email.provider,
        rawSha256: email.rawSha256,
        dkimDomain: email.dkimDomain,
        dkimSelector: email.dkimSelector,
        dkimPublicKeyHash: email.dkimPublicKeyHash,
        emailNullifier: email.emailNullifier,
        emailTimestamp: new Date(email.emailTimestamp * 1000),
        toEmailHash: email.toEmailHash,
        eventNameDisplay: email.eventNameDisplay,
        eventNameCanonical: email.eventNameCanonical,
        eventDate: email.eventDate,
        eventDay: email.eventDay,
        venueDisplay: email.venueDisplay,
        eventKeyHash: email.eventKeyHash,
        tickets: email.tickets,
        recipientHintHash: email.recipientHintHash,
        nameHintHash: email.nameHintHash,
        expiresAt: new Date(nowMs + VERIFICATION_TTL_MS),
      })
      .returning();
    if (!row) throw new Error("email verification insert returned no row");
    return { row, email };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await findByNullifier(services, email.emailNullifier);
    if (!raced) throw error;
    return { row: await reuseOrReject(services, raced, userId, expectedKind, nowMs), email };
  }
}
