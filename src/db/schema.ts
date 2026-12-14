/* oxlint-disable max-lines */
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { nanoid } from "nanoid";

import type { Hex32 } from "../shared/canonical";
import { RESOLVED_REASONS, RESOLVED_TYPES } from "../shared/deal-status";
import { DEAL_EVENT_TYPES } from "../shared/schemas";
import type { DealEventPayload } from "../shared/schemas";

const restrictDeleteCascadeUpdate = { onDelete: "restrict", onUpdate: "cascade" } as const;
const setNullDeleteCascadeUpdate = { onDelete: "set null", onUpdate: "cascade" } as const;
const cascadeDeleteCascadeUpdate = { onDelete: "cascade", onUpdate: "cascade" } as const;

const ts = (name: string) => integer(name, { mode: "timestamp_ms" });

function lifecycle() {
  return {
    createdAt: ts("created_at")
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: ts("updated_at")
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdateFn(() => new Date()),
    deletedAt: ts("deleted_at"),
  };
}

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => nanoid());

export const EMAIL_KINDS = [
  "listing_receipt",
  "seller_transfer_accepted",
  "buyer_transfer_accepted",
] as const;
export const EMAIL_SOURCES = ["eml_upload", "gmail", "demo_generator"] as const;
export const PROVIDERS = ["ticketmaster", "axs", "demo"] as const;
export const EVENT_ACTORS = ["seller", "buyer", "keeper", "system", "external"] as const;

export interface TicketRecord {
  index: number;
  sectionDisplay: string;
  rowDisplay: string;
  seatDisplay: string;
  section: string;
  row: string;
  seat: string;
  seatHash: Hex32;
}

export const user = sqliteTable("user", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  ...lifecycle(),
});

export const session = sqliteTable(
  "session",
  {
    id: id(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, cascadeDeleteCascadeUpdate),
    ...lifecycle(),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: id(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, cascadeDeleteCascadeUpdate),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    ...lifecycle(),
  },
  (t) => [
    index("account_user_id_idx").on(t.userId),
    uniqueIndex("account_provider_account_idx").on(t.providerId, t.accountId),
  ],
);

export const verification = sqliteTable(
  "verification",
  {
    id: id(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    ...lifecycle(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const wallets = sqliteTable(
  "wallets",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, restrictDeleteCascadeUpdate),
    chainId: integer("chain_id").notNull(),
    address: text("address").notNull(),
    kind: text("kind", { enum: ["cdp_smart_account", "simulated"] }).notNull(),
    providerAccountRef: text("provider_account_ref"),
    balanceUnits: integer("balance_units").notNull().default(0),
    balanceSyncedAt: ts("balance_synced_at"),
    lastFaucetClaimedAt: ts("last_faucet_claimed_at"),
    ...lifecycle(),
  },
  (t) => [
    uniqueIndex("wallets_user_chain_idx")
      .on(t.userId, t.chainId)
      .where(sql`${t.deletedAt} IS NULL`),
    uniqueIndex("wallets_chain_address_idx").on(t.chainId, t.address),
  ],
);

export const emailVerifications = sqliteTable(
  "email_verifications",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, restrictDeleteCascadeUpdate),
    kind: text("kind", { enum: EMAIL_KINDS }).notNull(),
    source: text("source", { enum: EMAIL_SOURCES }).notNull(),
    provider: text("provider", { enum: PROVIDERS }).notNull(),
    rawSha256: text("raw_sha256").notNull(),
    dkimDomain: text("dkim_domain").notNull(),
    dkimSelector: text("dkim_selector").notNull(),
    dkimPublicKeyHash: text("dkim_public_key_hash").$type<Hex32>().notNull(),
    emailNullifier: text("email_nullifier").$type<Hex32>().notNull().unique(),
    emailTimestamp: ts("email_timestamp").notNull(),
    toEmailHash: text("to_email_hash").$type<Hex32>().notNull(),
    eventNameDisplay: text("event_name_display").notNull(),
    eventNameCanonical: text("event_name_canonical").notNull(),
    eventDate: text("event_date").notNull(),
    eventDay: integer("event_day").notNull(),
    venueDisplay: text("venue_display"),
    eventKeyHash: text("event_key_hash").$type<Hex32>().notNull(),
    tickets: text("tickets", { mode: "json" }).$type<TicketRecord[]>().notNull(),
    recipientHintHash: text("recipient_hint_hash").$type<Hex32>(),
    nameHintHash: text("name_hint_hash").$type<Hex32>(),
    expiresAt: ts("expires_at").notNull(),
    ...lifecycle(),
  },
  (t) => [index("email_verifications_user_created_idx").on(t.userId, sql`${t.createdAt} DESC`)],
);

export const deals = sqliteTable(
  "deals",
  {
    id: id(),
    sellerUserId: text("seller_user_id")
      .notNull()
      .references(() => user.id, restrictDeleteCascadeUpdate),
    buyerUserId: text("buyer_user_id").references(() => user.id, restrictDeleteCascadeUpdate),
    listingVerificationId: text("listing_verification_id")
      .notNull()
      .references(() => emailVerifications.id, restrictDeleteCascadeUpdate),
    listingSeatIndex: integer("listing_seat_index").notNull(),
    provider: text("provider", { enum: PROVIDERS }).notNull(),
    eventNameDisplay: text("event_name_display").notNull(),
    eventNameCanonical: text("event_name_canonical").notNull(),
    eventDate: text("event_date").notNull(),
    eventDay: integer("event_day").notNull(),
    venueDisplay: text("venue_display"),
    sectionDisplay: text("section_display").notNull(),
    rowDisplay: text("row_display").notNull(),
    seatDisplay: text("seat_display").notNull(),
    section: text("section").notNull(),
    row: text("row").notNull(),
    seat: text("seat").notNull(),
    seatHash: text("seat_hash").notNull(),
    eventKeyHash: text("event_key_hash").$type<Hex32>().notNull(),
    listingNullifier: text("listing_nullifier").notNull(),
    sellerNameHintHash: text("seller_name_hint_hash"),
    priceCents: integer("price_cents").notNull(),
    feeBps: integer("fee_bps").notNull(),
    feeCents: integer("fee_cents").notNull(),
    sellerPayoutCents: integer("seller_payout_cents").notNull(),
    comparisonFeeBps: integer("comparison_fee_bps").notNull(),
    comparisonFeeCents: integer("comparison_fee_cents").notNull(),
    savingsCents: integer("savings_cents").notNull(),
    chainId: integer("chain_id").notNull(),
    escrowAddress: text("escrow_address").notNull(),
    onchainDealId: text("onchain_deal_id").$type<Hex32>().notNull(),
    buyerTransferEmail: text("buyer_transfer_email"),
    buyerEmailHash: text("buyer_email_hash"),
    buyerEmailCommitment: text("buyer_email_commitment"),
    recipientHintHash: text("recipient_hint_hash").$type<Hex32>(),
    buyerReservedUntil: ts("buyer_reserved_until"),
    openedAt: ts("opened_at"),
    fundedAt: ts("funded_at"),
    transferWindowEndsAt: ts("transfer_window_ends_at"),
    buyerVerifiedAt: ts("buyer_verified_at"),
    transferMarkedAt: ts("transfer_marked_at"),
    inspectWindowEndsAt: ts("inspect_window_ends_at"),
    refundableAt: ts("refundable_at"),
    claimInitiatedAt: ts("claim_initiated_at"),
    claimWindowEndsAt: ts("claim_window_ends_at"),
    claimEmailAt: ts("claim_email_at"),
    resolvedAt: ts("resolved_at"),
    resolvedType: text("resolved_type", { enum: RESOLVED_TYPES }),
    resolvedReason: text("resolved_reason", { enum: RESOLVED_REASONS }),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
    transferWindowSeconds: integer("transfer_window_seconds").notNull().default(7200),
    ...lifecycle(),
  },
  (t) => [
    uniqueIndex("deals_onchain_deal_id_idx").on(t.onchainDealId),
    uniqueIndex("deals_listing_nullifier_active_idx")
      .on(t.listingNullifier)
      .where(sql`${t.resolvedAt} IS NULL AND ${t.deletedAt} IS NULL`),
    index("deals_seller_created_idx").on(t.sellerUserId, sql`${t.createdAt} DESC`),
    index("deals_buyer_created_idx").on(t.buyerUserId, sql`${t.createdAt} DESC`),
    index("deals_keeper_refundable_idx")
      .on(t.refundableAt)
      .where(
        sql`${t.resolvedAt} IS NULL AND ${t.claimInitiatedAt} IS NULL AND ${t.fundedAt} IS NOT NULL`,
      ),
    index("deals_keeper_claim_idx")
      .on(t.claimWindowEndsAt)
      .where(sql`${t.resolvedAt} IS NULL AND ${t.claimInitiatedAt} IS NOT NULL`),
    index("deals_public_open_idx")
      .on(sql`${t.createdAt} DESC`, sql`${t.id} DESC`)
      .where(
        sql`${t.isPublic} = 1 AND ${t.openedAt} IS NOT NULL AND ${t.fundedAt} IS NULL AND ${t.resolvedAt} IS NULL AND ${t.deletedAt} IS NULL`,
      ),
    check("deals_price_range", sql`${t.priceCents} BETWEEN 100 AND 1000000`),
    check("deals_transfer_window_range", sql`${t.transferWindowSeconds} BETWEEN 60 AND 86400`),
    check("deals_fee_split", sql`${t.feeCents} + ${t.sellerPayoutCents} = ${t.priceCents}`),
    check("deals_resolved_type", sql`(${t.resolvedAt} IS NULL) = (${t.resolvedType} IS NULL)`),
    check(
      "deals_resolved_reason",
      sql`(${t.resolvedType} IS NULL) = (${t.resolvedReason} IS NULL)`,
    ),
  ],
);

export const dealProofs = sqliteTable(
  "deal_proofs",
  {
    id: id(),
    dealId: text("deal_id")
      .notNull()
      .references(() => deals.id, restrictDeleteCascadeUpdate),
    emailVerificationId: text("email_verification_id")
      .notNull()
      .references(() => emailVerifications.id, restrictDeleteCascadeUpdate),
    role: text("role", { enum: ["listing", "claim", "dispute"] }).notNull(),
    submittedByUserId: text("submitted_by_user_id")
      .notNull()
      .references(() => user.id, restrictDeleteCascadeUpdate),
    acceptNullifier: text("accept_nullifier"),
    txHash: text("tx_hash"),
    submittedAt: ts("submitted_at"),
    resolvedAt: ts("resolved_at"),
    resolvedType: text("resolved_type", { enum: ["accepted", "rejected"] }),
    resolvedReason: text("resolved_reason"),
    ...lifecycle(),
  },
  (t) => [
    uniqueIndex("deal_proofs_verification_accepted_idx")
      .on(t.emailVerificationId)
      .where(sql`${t.role} IN ('claim','dispute') AND ${t.resolvedType} = 'accepted'`),
    uniqueIndex("deal_proofs_deal_role_accepted_idx")
      .on(t.dealId, t.role)
      .where(sql`${t.resolvedType} = 'accepted'`),
    index("deal_proofs_deal_created_idx").on(t.dealId, t.createdAt),
  ],
);

export const dealEvents = sqliteTable(
  "deal_events",
  {
    id: id(),
    dealId: text("deal_id")
      .notNull()
      .references(() => deals.id, restrictDeleteCascadeUpdate),
    seq: integer("seq").notNull(),
    type: text("type", { enum: DEAL_EVENT_TYPES }).notNull(),
    actor: text("actor", { enum: EVENT_ACTORS }).notNull(),
    actorUserId: text("actor_user_id").references(() => user.id, setNullDeleteCascadeUpdate),
    payload: text("payload", { mode: "json" }).$type<DealEventPayload>().notNull(),
    txHash: text("tx_hash"),
    logIndex: integer("log_index"),
    occurredAt: ts("occurred_at").notNull(),
    ...lifecycle(),
  },
  (t) => [
    uniqueIndex("deal_events_deal_seq_idx").on(t.dealId, t.seq),
    uniqueIndex("deal_events_tx_log_idx")
      .on(t.txHash, t.logIndex)
      .where(sql`${t.txHash} IS NOT NULL`),
  ],
);

export const chainSyncCursors = sqliteTable(
  "chain_sync_cursors",
  {
    chainId: integer("chain_id").notNull(),
    escrowAddress: text("escrow_address").notNull(),
    lastProcessedBlock: integer("last_processed_block").notNull(),
    ...lifecycle(),
  },
  (t) => [primaryKey({ columns: [t.chainId, t.escrowAddress] })],
);

export const simChain = sqliteTable("sim_chain", {
  id: text("id").primaryKey(),
  blockNumber: integer("block_number").notNull(),
  ...lifecycle(),
});

export const simBalances = sqliteTable("sim_balances", {
  address: text("address").primaryKey(),
  units: text("units").notNull(),
  ...lifecycle(),
});

export const simDeals = sqliteTable("sim_deals", {
  onchainDealId: text("onchain_deal_id").primaryKey(),
  state: text("state", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  ...lifecycle(),
});

export const simNullifiers = sqliteTable("sim_nullifiers", {
  nullifier: text("nullifier").primaryKey(),
  kind: text("kind", { enum: ["listing_lock", "listing_burn", "accept"] }).notNull(),
  dealId: text("deal_id"),
  ...lifecycle(),
});

export const simLogs = sqliteTable(
  "sim_logs",
  {
    blockNumber: integer("block_number").notNull(),
    logIndex: integer("log_index").notNull(),
    txHash: text("tx_hash").notNull(),
    eventName: text("event_name").notNull(),
    args: text("args", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    ...lifecycle(),
  },
  (t) => [primaryKey({ columns: [t.blockNumber, t.logIndex] })],
);

export type UserRow = typeof user.$inferSelect;
export type WalletRow = typeof wallets.$inferSelect;
export type EmailVerificationRow = typeof emailVerifications.$inferSelect;
export type DealRow = typeof deals.$inferSelect;
export type NewDealRow = typeof deals.$inferInsert;
export type DealProofRow = typeof dealProofs.$inferSelect;
export type DealEventRow = typeof dealEvents.$inferSelect;
