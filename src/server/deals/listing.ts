// verify, create, read and list share one set of seat-standing helpers
/* oxlint-disable max-lines */
import { and, asc, desc, eq, gt, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { nanoid } from "nanoid";
import { Temporal } from "temporal-polyfill";
import type { z } from "zod";

import { isUniqueViolation, schema } from "../../db";
import type { DealRow, EmailVerificationRow } from "../../db/schema";
import { refFromDealId } from "../../shared/commitments";
import {
  BURNING_REASONS,
  COMPARISON_FEE_BPS,
  FEE_BPS,
  MAX_TRANSFER_WINDOW_SECONDS,
  MIN_DEMO_TRANSFER_WINDOW_SECONDS,
  MIN_TRANSFER_WINDOW_SECONDS,
  centsToUnits,
  defaultTransferWindowSeconds,
  isEventPast,
  priceBreakdown,
} from "../../shared/deal-status";
import type { DealSummaryT, DealViewT, procedureSchemas } from "../../shared/schemas";
import { VerificationId } from "../../shared/schemas";
import { AppError } from "../app-error";
import { PROOF_KIND } from "../chain/adapter";
import type { Hex32 } from "../chain/adapter";
import { asAddress, asHex32 } from "../chain/brands";
import { ingestEmail, rowToVerified } from "../email/pipeline";
import type { EmailInputT } from "../email/pipeline";
import { chainNowMs } from "../services";
import type { Services } from "../services";
import { ensureWalletRow } from "../wallet";
import { actorFor, loadDeal, submitChainCall, viewOf } from "./common";
import type { SessionUser } from "./common";
import { appendDealEvent } from "./events";
import { publishApplied } from "./notify";
import { buildDealSummary, buildDealView, isoFromMs, roleOf } from "./view";

const LISTING_VERIFICATIONS_PER_HOUR = 20;
const HOUR_MS = 3_600_000;

type VerifyOutput = z.infer<typeof procedureSchemas.dealsVerifyListingEmail.output>;
type ListInput = z.infer<typeof procedureSchemas.dealsListMine.input>;
type ListPublicInput = z.infer<typeof procedureSchemas.dealsListPublic.input>;

async function enforceListingRateLimit(services: Services, userId: string): Promise<void> {
  const since = new Date(Temporal.Now.instant().epochMilliseconds - HOUR_MS);
  const recent = await services.db
    .select({ createdAt: schema.emailVerifications.createdAt })
    .from(schema.emailVerifications)
    .where(
      and(
        eq(schema.emailVerifications.userId, userId),
        eq(schema.emailVerifications.kind, "listing_receipt"),
        gt(schema.emailVerifications.createdAt, since),
      ),
    )
    .orderBy(schema.emailVerifications.createdAt);
  const oldest = recent[0];
  if (recent.length < LISTING_VERIFICATIONS_PER_HOUR || !oldest) return;
  throw new AppError("RATE_LIMITED", {
    retryAt: isoFromMs(oldest.createdAt.getTime() + HOUR_MS),
  });
}

/** A seat is unavailable when a live deal holds its nullifier or a finished deal burned it. */
async function seatStanding(
  services: Services,
  nullifier: string,
): Promise<{ state: "free" } | { state: "live"; deal: DealRow } | { state: "sold" }> {
  const rows = await services.db
    .select()
    .from(schema.deals)
    .where(and(eq(schema.deals.listingNullifier, nullifier), isNull(schema.deals.deletedAt)));
  const live = rows.find((row) => row.resolvedAt === null);
  if (live) return { state: "live", deal: live };
  const burned = rows.some(
    (row) => row.resolvedReason && BURNING_REASONS.includes(row.resolvedReason),
  );
  return burned ? { state: "sold" } : { state: "free" };
}

function nullifierFor(services: Services, row: EmailVerificationRow, seatHash: string): Hex32 {
  return services.runtime.adapter.listingNullifier(asHex32(seatHash), asHex32(row.toEmailHash));
}

export async function verifyListingEmail(
  services: Services,
  user: SessionUser,
  input: { email: EmailInputT; priceCents?: number },
): Promise<VerifyOutput> {
  await enforceListingRateLimit(services, user.id);
  const { row } = await ingestEmail(services, user.id, input.email, "listing_receipt");
  const nowMs = await chainNowMs(services);
  if (isEventPast(row.eventDay, Math.floor(nowMs / 1000))) throw new AppError("EVENT_IN_PAST");
  const seats = await Promise.all(
    row.tickets.map(async (ticket) => ({
      index: ticket.index,
      section: ticket.sectionDisplay,
      row: ticket.rowDisplay,
      seat: ticket.seatDisplay,
      alreadyListed:
        (await seatStanding(services, nullifierFor(services, row, ticket.seatHash))).state !==
        "free",
    })),
  );
  return {
    verificationId: VerificationId.parse(row.id),
    ticket: {
      provider: row.provider,
      eventName: row.eventNameDisplay,
      eventDate: row.eventDate,
      venue: row.venueDisplay,
    },
    seats,
    expiresAt: isoFromMs(row.expiresAt.getTime()),
    pricing: {
      feeBps: FEE_BPS,
      comparisonFeeBps: COMPARISON_FEE_BPS,
      preview: input.priceCents === undefined ? null : priceBreakdown(input.priceCents),
    },
  };
}

async function loadVerification(
  services: Services,
  user: SessionUser,
  verificationId: string,
  nowMs: number,
): Promise<EmailVerificationRow> {
  const [row] = await services.db
    .select()
    .from(schema.emailVerifications)
    .where(eq(schema.emailVerifications.id, verificationId));
  if (!row || row.deletedAt) throw new AppError("VERIFICATION_EXPIRED");
  if (row.userId !== user.id || row.kind !== "listing_receipt") throw new AppError("FORBIDDEN");
  if (row.expiresAt.getTime() <= nowMs) throw new AppError("VERIFICATION_EXPIRED");
  return row;
}

async function assertSeatFree(services: Services, nullifier: string): Promise<void> {
  const standing = await seatStanding(services, nullifier);
  if (standing.state === "sold") throw new AppError("SEAT_ALREADY_SOLD");
  if (standing.state !== "live") return;
  if (standing.deal.fundedAt) throw new AppError("SEAT_IN_ESCROW");
  throw new AppError("SEAT_ALREADY_LISTED", { dealId: standing.deal.id });
}

async function insertPendingDeal(
  services: Services,
  values: typeof schema.deals.$inferInsert,
): Promise<void> {
  try {
    await services.db.insert(schema.deals).values(values);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    await assertSeatFree(services, values.listingNullifier);
    throw new AppError("SEAT_ALREADY_LISTED", { dealId: null });
  }
}

async function discardPendingDeal(
  services: Services,
  dealId: string,
  nowMs: number,
): Promise<void> {
  await services.db
    .update(schema.deals)
    .set({ deletedAt: new Date(nowMs) })
    .where(eq(schema.deals.id, dealId));
}

function resolveTransferWindow(
  services: Services,
  isPublic: boolean,
  requested: number | undefined,
): number {
  const seconds = requested ?? defaultTransferWindowSeconds(isPublic);
  const minWindow = services.config.demo
    ? MIN_DEMO_TRANSFER_WINDOW_SECONDS
    : MIN_TRANSFER_WINDOW_SECONDS;
  if (seconds < minWindow || seconds > MAX_TRANSFER_WINDOW_SECONDS)
    throw new AppError("INPUT_INVALID", {
      issues: [
        {
          path: "transferWindowSeconds",
          message: services.config.demo
            ? "Pick a transfer window between 1 minute and 24 hours."
            : "Pick a transfer window between 2 hours and 24 hours.",
        },
      ],
    });
  return seconds;
}

function pendingDealValues(params: {
  id: string;
  userId: string;
  verification: EmailVerificationRow;
  ticket: EmailVerificationRow["tickets"][number];
  nullifier: Hex32;
  priceCents: number;
  chainId: number;
  escrowAddress: string;
  onchainDealId: Hex32;
  isPublic: boolean;
  transferWindowSeconds: number;
}) {
  const { verification, ticket } = params;
  const money = priceBreakdown(params.priceCents);
  return {
    id: params.id,
    sellerUserId: params.userId,
    listingVerificationId: verification.id,
    listingSeatIndex: ticket.index,
    provider: verification.provider,
    eventNameDisplay: verification.eventNameDisplay,
    eventNameCanonical: verification.eventNameCanonical,
    eventDate: verification.eventDate,
    eventDay: verification.eventDay,
    venueDisplay: verification.venueDisplay,
    sectionDisplay: ticket.sectionDisplay,
    rowDisplay: ticket.rowDisplay,
    seatDisplay: ticket.seatDisplay,
    section: ticket.section,
    row: ticket.row,
    seat: ticket.seat,
    seatHash: ticket.seatHash,
    eventKeyHash: verification.eventKeyHash,
    listingNullifier: params.nullifier,
    sellerNameHintHash: verification.nameHintHash,
    priceCents: params.priceCents,
    feeBps: FEE_BPS,
    feeCents: money.feeCents,
    sellerPayoutCents: money.sellerPayoutCents,
    comparisonFeeBps: COMPARISON_FEE_BPS,
    comparisonFeeCents: money.comparisonFeeCents,
    savingsCents: money.savingsCents,
    chainId: params.chainId,
    escrowAddress: params.escrowAddress,
    onchainDealId: params.onchainDealId,
    isPublic: params.isPublic,
    transferWindowSeconds: params.transferWindowSeconds,
  };
}

export async function createDeal(
  services: Services,
  user: SessionUser,
  input: {
    verificationId: string;
    seatIndex: number;
    priceCents: number;
    isPublic?: boolean;
    transferWindowSeconds?: number;
  },
): Promise<{ deal: DealViewT; shareUrl: string }> {
  const isPublic = input.isPublic ?? false;
  const transferWindowSeconds = resolveTransferWindow(
    services,
    isPublic,
    input.transferWindowSeconds,
  );

  const nowMs = await chainNowMs(services);
  const verification = await loadVerification(services, user, input.verificationId, nowMs);
  if (isEventPast(verification.eventDay, Math.floor(nowMs / 1000)))
    throw new AppError("EVENT_IN_PAST");
  const ticket = verification.tickets.find((candidate) => candidate.index === input.seatIndex);
  if (!ticket)
    throw new AppError("INPUT_INVALID", {
      issues: [{ path: "seatIndex", message: "Pick one of the seats from your email." }],
    });
  const { adapter, prover } = services.runtime;
  const wallet = await ensureWalletRow(services, user.id);
  const sellerAddress = asAddress(wallet.address);
  const nullifier = nullifierFor(services, verification, ticket.seatHash);
  await assertSeatFree(services, nullifier);

  const id = nanoid();
  const ref = refFromDealId(id);
  await insertPendingDeal(
    services,
    pendingDealValues({
      id,
      userId: user.id,
      verification,
      ticket,
      nullifier,
      priceCents: input.priceCents,
      chainId: services.config.chainId,
      escrowAddress: adapter.escrowAddress,
      onchainDealId: adapter.computeDealId(sellerAddress, ref),
      isPublic,
      transferWindowSeconds,
    }),
  );
  const listedSeq = await appendDealEvent(services.db, id, {
    type: "listed",
    payload: { type: "listed", priceCents: input.priceCents },
    actor: "seller",
    actorUserId: user.id,
    occurredAt: new Date(nowMs),
  });
  const deal = await loadDeal(services, id);
  try {
    const proved = await prover.prove({
      verified: rowToVerified(verification),
      expectedKind: PROOF_KIND.ListingReceipt,
      subject: sellerAddress,
      seatIndex: ticket.index,
    });
    if (proved.status !== "ready") throw new AppError("SERVICE_UNAVAILABLE", { retryAt: null });
    const actor = await actorFor(services, user.id);
    const { tx } = await submitChainCall(services, { deal, userId: user.id }, () =>
      adapter.openDeal(actor, {
        ref,
        amount: centsToUnits(input.priceCents),
        proof: proved.proof,
        transferWindowSeconds,
      }),
    );
    await services.db.insert(schema.dealProofs).values({
      dealId: id,
      emailVerificationId: verification.id,
      role: "listing",
      submittedByUserId: user.id,
      txHash: tx.txHash,
      submittedAt: new Date(nowMs),
      resolvedAt: new Date(nowMs),
      resolvedType: "accepted",
    });
  } catch (error) {
    await discardPendingDeal(services, id, nowMs);
    throw error;
  }
  await publishApplied(services.publisher, [{ dealId: id, seq: listedSeq }]);
  return {
    deal: await viewOf(services, id, user.id),
    shareUrl: new URL(`/t/${id}`, services.config.publicAppUrl).toString(),
  };
}

export async function getDeal(
  services: Services,
  userId: string | null,
  dealId: string,
): Promise<DealViewT> {
  const deal = await loadDeal(services, dealId);
  const nowMs = await chainNowMs(services);
  if (!deal.openedAt && roleOf(deal, { userId }) !== "seller") throw new AppError("NOT_FOUND");
  return buildDealView(services.db, deal, { userId }, nowMs);
}

function cursorFilter(cursor: string | undefined): SQL | undefined {
  if (!cursor) return undefined;
  const [createdAtMs, id] = cursor.split(":");
  const at = Number(createdAtMs);
  if (!id || !Number.isInteger(at))
    throw new AppError("INPUT_INVALID", {
      issues: [{ path: "cursor", message: "That page marker isn't valid." }],
    });
  return or(
    lt(schema.deals.createdAt, new Date(at)),
    and(eq(schema.deals.createdAt, new Date(at)), lt(schema.deals.id, id)),
  );
}

export async function listMine(
  services: Services,
  userId: string,
  input: ListInput,
): Promise<{ items: DealSummaryT[]; nextCursor: string | null }> {
  const selling = eq(schema.deals.sellerUserId, userId);
  const buying = and(eq(schema.deals.buyerUserId, userId), isNotNull(schema.deals.fundedAt));
  const mine =
    input.role === "selling" ? selling : input.role === "buying" ? buying : or(selling, buying);
  const state =
    input.state === "active"
      ? isNull(schema.deals.resolvedAt)
      : input.state === "closed"
        ? isNotNull(schema.deals.resolvedAt)
        : undefined;
  const rows = await services.db
    .select()
    .from(schema.deals)
    .where(and(isNull(schema.deals.deletedAt), mine, state, cursorFilter(input.cursor)))
    .orderBy(desc(schema.deals.createdAt), desc(schema.deals.id))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const nowMs = await chainNowMs(services);
  return {
    items: await Promise.all(
      page.map((row) => buildDealSummary(services.db, row, { userId }, nowMs)),
    ),
    nextCursor: rows.length > input.limit && last ? `${last.createdAt.getTime()}:${last.id}` : null,
  };
}

export async function listPublic(
  services: Services,
  input: ListPublicInput,
): Promise<{ items: DealSummaryT[] }> {
  const providerFilter =
    input.provider === "all" ? undefined : eq(schema.deals.provider, input.provider);
  const order =
    input.sort === "price_asc"
      ? [asc(schema.deals.priceCents), desc(schema.deals.createdAt), desc(schema.deals.id)]
      : input.sort === "price_desc"
        ? [desc(schema.deals.priceCents), desc(schema.deals.createdAt), desc(schema.deals.id)]
        : [desc(schema.deals.createdAt), desc(schema.deals.id)];
  const rows = await services.db
    .select()
    .from(schema.deals)
    .where(
      and(
        eq(schema.deals.isPublic, true),
        isNotNull(schema.deals.openedAt),
        isNull(schema.deals.fundedAt),
        isNull(schema.deals.resolvedAt),
        isNull(schema.deals.deletedAt),
        providerFilter,
      ),
    )
    .orderBy(...order)
    .limit(input.query ? 200 : input.limit);
  const needle = input.query?.toLowerCase() ?? "";
  const matched = needle
    ? rows.filter(
        (row) =>
          row.eventNameDisplay.toLowerCase().includes(needle) ||
          (row.venueDisplay?.toLowerCase().includes(needle) ?? false) ||
          row.sectionDisplay.toLowerCase().includes(needle),
      )
    : rows;
  const nowMs = await chainNowMs(services);
  return {
    items: await Promise.all(
      matched
        .slice(0, input.limit)
        .map((row) => buildDealSummary(services.db, row, { userId: null }, nowMs)),
    ),
  };
}
