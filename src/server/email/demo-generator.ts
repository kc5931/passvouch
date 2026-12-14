import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { Temporal } from "temporal-polyfill";

import { schema } from "../../db";
import type { DealRow } from "../../db/schema";
import { DEMO_DKIM_DOMAIN, DEMO_DKIM_SELECTOR } from "../../lib/zkemail/parsers";
import {
  buyerAcceptedMessage,
  listingReceiptMessage,
  sellerAcceptedMessage,
} from "../../lib/zkemail/samples";
import type { SampleBase, SampleEvent, SampleSeat } from "../../lib/zkemail/samples";
import {
  createDkimSigner,
  exportDkimSigner,
  importDkimSigner,
  signMessage,
} from "../../lib/zkemail/signer";
import type { DkimSigner } from "../../lib/zkemail/signer";
import type { EmailKindName } from "../../lib/zkemail/types";
import { MASK_POLICY, maskHint, normEmail } from "../../shared/canonical";
import { AppError } from "../app-error";
import type { PassVouchEnv } from "../env";
import type { KvLike, Services } from "../services";

const SAMPLE_TTL_SECONDS = 3600;
const DEMO_KEY_KV = "demo-dkim-pkcs8";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const signers = new WeakMap<object, Promise<DkimSigner>>();

async function resolveDemoSigner(env: PassVouchEnv, kv: KvLike | null): Promise<DkimSigner> {
  if (env.DEMO_DKIM_PRIVATE_KEY)
    return importDkimSigner(DEMO_DKIM_DOMAIN, DEMO_DKIM_SELECTOR, env.DEMO_DKIM_PRIVATE_KEY);
  if (!kv) throw new AppError("SERVICE_UNAVAILABLE", { retryAt: null });
  const stored = await kv.get(DEMO_KEY_KV);
  if (stored) return importDkimSigner(DEMO_DKIM_DOMAIN, DEMO_DKIM_SELECTOR, stored);
  const created = await createDkimSigner(DEMO_DKIM_DOMAIN, DEMO_DKIM_SELECTOR);
  await kv.put(DEMO_KEY_KV, (await exportDkimSigner(created)).privateKeyPkcs8);
  return created;
}

/**
 * The testnet-only signer for `demo-mail.passvouch.app`: `DEMO_DKIM_PRIVATE_KEY`, else a key
 * generated once and kept in KV so every isolate verifies against the same public half.
 */
export function getDemoSigner(env: PassVouchEnv, kv: KvLike | null): Promise<DkimSigner> {
  const cacheKey: object = env.DB;
  let pending = signers.get(cacheKey);
  if (!pending) {
    pending = resolveDemoSigner(env, kv);
    signers.set(cacheKey, pending);
    pending.catch(() => signers.delete(cacheKey));
  }
  return pending;
}

function sampleKey(userId: string, sampleId: string): string {
  return `demo-sample:${userId}:${sampleId}`;
}

export async function loadDemoSample(
  kv: KvLike | null,
  userId: string,
  sampleId: string,
): Promise<string | null> {
  return kv ? kv.get(sampleKey(userId, sampleId)) : null;
}

function two(value: number): string {
  return String(value).padStart(2, "0");
}

function rfc5322Date(epochSeconds: number): string {
  const time = Temporal.Instant.fromEpochMilliseconds(epochSeconds * 1000).toZonedDateTimeISO(
    "UTC",
  );
  return `${WEEKDAYS[time.dayOfWeek - 1]}, ${time.day} ${MONTHS[time.month - 1]} ${time.year} ${two(time.hour)}:${two(time.minute)}:${two(time.second)} +0000`;
}

/** `Sat • Jun 20, 2026 • 7:30 PM`, the line shape the parsers read. */
function eventDateLine(isoDate: string): string {
  const date = Temporal.PlainDate.from(isoDate);
  return `${WEEKDAYS[date.dayOfWeek - 1]} • ${MONTHS[date.month - 1]} ${date.day}, ${date.year} • 7:30 PM`;
}

function randomBelow(limit: number): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! % limit;
}

function eventOfDeal(deal: DealRow): SampleEvent {
  return {
    name: deal.eventNameDisplay,
    dateLine: eventDateLine(deal.eventDate),
    venue: deal.venueDisplay ?? undefined,
  };
}

function dealSeat(deal: DealRow, variant: "match" | "wrong_seat"): SampleSeat {
  const seat = { section: deal.sectionDisplay, row: deal.rowDisplay, seat: deal.seatDisplay };
  if (variant === "match") return seat;
  const next = Number(seat.seat);
  return { ...seat, seat: Number.isInteger(next) ? String(next + 1) : `${seat.seat}9` };
}

async function loadDealFor(services: Services, dealId: string | undefined): Promise<DealRow> {
  if (!dealId) throw new AppError("NOT_FOUND");
  const [deal] = await services.db.select().from(schema.deals).where(eq(schema.deals.id, dealId));
  if (!deal) throw new AppError("NOT_FOUND");
  return deal;
}

export interface SampleInput {
  kind: EmailKindName;
  dealId?: string;
  variant: "match" | "wrong_seat";
}

export interface SampleUser {
  id: string;
  name: string;
  email: string;
}

/** Builds and signs a demo `.eml` for the current user and parks it in KV for `source: "demo"`. */
export async function createSampleEmail(
  services: Services,
  user: SampleUser,
  input: SampleInput,
): Promise<{ sampleId: string; fileName: string }> {
  if (!services.config.demo || !services.kv) throw new AppError("NOT_FOUND");
  const nowSeconds = await services.runtime.adapter.now();
  const base = {
    provider: "demo" as const,
    messageId: crypto.randomUUID(),
    date: rfc5322Date(nowSeconds),
  };
  const firstName = user.name.trim().split(/\s+/)[0] ?? "Fan";
  const spec = await specFor(services, user, input, base, firstName, nowSeconds);
  const signer = await getDemoSigner(services.env, services.kv);
  const eml = await signMessage(signer, spec, { signedAtSeconds: nowSeconds });
  const sampleId = nanoid();
  await services.kv.put(sampleKey(user.id, sampleId), eml, { expirationTtl: SAMPLE_TTL_SECONDS });
  return { sampleId, fileName: `passvouch-demo-${input.kind.replaceAll("_", "-")}.eml` };
}

async function specFor(
  services: Services,
  user: SampleUser,
  input: SampleInput,
  base: Omit<SampleBase, "to" | "event">,
  firstName: string,
  nowSeconds: number,
) {
  if (input.kind === "listing_receipt") {
    const day = Temporal.Instant.fromEpochMilliseconds(nowSeconds * 1000)
      .toZonedDateTimeISO("UTC")
      .add({ days: 14 });
    const seat: SampleSeat = {
      section: String(101 + randomBelow(30)),
      row: String(1 + randomBelow(30)),
      seat: String(1 + randomBelow(30)),
    };
    return listingReceiptMessage({
      ...base,
      to: user.email,
      event: {
        name: "PassVouch Demo Night",
        dateLine: eventDateLine(day.toPlainDate().toString()),
        venue: "The Demo Arena",
      },
      ownerFirstName: firstName,
      seats: [seat],
    });
  }
  const deal = await loadDealFor(services, input.dealId);
  if (!deal.buyerTransferEmail) throw new AppError("WRONG_STATE", { status: "open" });
  if (input.kind === "seller_transfer_accepted") {
    if (deal.sellerUserId !== user.id) throw new AppError("FORBIDDEN");
    return sellerAcceptedMessage({
      ...base,
      to: user.email,
      event: eventOfDeal(deal),
      maskedRecipient: maskHint(normEmail(deal.buyerTransferEmail), MASK_POLICY.DEMO),
      seats: [dealSeat(deal, "match")],
    });
  }
  if (deal.buyerUserId !== user.id) throw new AppError("FORBIDDEN");
  const [seller] = await services.db
    .select({ name: schema.user.name })
    .from(schema.user)
    .where(eq(schema.user.id, deal.sellerUserId));
  return buyerAcceptedMessage({
    ...base,
    to: deal.buyerTransferEmail,
    event: eventOfDeal(deal),
    senderFirstName: seller?.name.trim().split(/\s+/)[0] ?? "Fan",
    seats: [dealSeat(deal, input.variant)],
  });
}
