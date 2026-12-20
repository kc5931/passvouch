import { MAX_EML_BYTES } from "../../shared/limits";
import { sha256, verifyDkim } from "./dkim";
import { toHex, utf8Encode } from "./encoding";
import { allowedDkimDomains, parseVerifiedEmail } from "./parsers";
import type { DkimKeyResolver, EmailKindName, VerifiedEmail, VerifyFailure } from "./types";

export interface VerifierContext {
  resolver: DkimKeyResolver;
  /** `demo-mail.passvouch.app` is accepted only on testnet and the simulator. */
  allowDemo: boolean;
  nowMs?: number;
}

export type EmailVerification = { ok: true; email: VerifiedEmail } | VerifyFailure;

/**
 * Spec §5.1: DKIM-verify (RSA-SHA256, allowlisted `d=`, no `l=`, signed
 * `From`/`To`/`Subject`/`Date`), classify, extract, canonicalize, and hash. `expectedKind` makes a
 * mismatch a typed failure.
 */
export async function verifyEmail(
  raw: string,
  context: VerifierContext,
  expectedKind?: EmailKindName,
): Promise<EmailVerification> {
  const bytes = utf8Encode(raw);
  if (bytes.length > MAX_EML_BYTES || bytes.length === 0)
    return { ok: false, stage: "parse", reason: "unsigned-required-header" };
  const dkim = await verifyDkim(raw, {
    resolver: context.resolver,
    nowMs: context.nowMs,
    allowedDomains: allowedDkimDomains(context.allowDemo),
  });
  if (!dkim.ok) return { ok: false, stage: "dkim", reason: dkim.reason, detail: dkim.detail };
  const parsed = parseVerifiedEmail(dkim, {
    allowDemo: context.allowDemo,
    expectedKind,
    rawSha256: toHex(await sha256(bytes)),
  });
  return parsed.ok ? { ok: true, email: parsed.value } : parsed;
}
