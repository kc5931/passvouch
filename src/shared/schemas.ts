/* oxlint-disable max-lines */
import { z } from "zod";

import {
  DEAL_STATUSES,
  MAX_PRICE_CENTS,
  MIN_PRICE_CENTS,
  RESOLVED_REASONS,
  RESOLVED_TYPES,
} from "./deal-status";
import { MAX_EML_BYTES } from "./limits";

/** Strict Zod v4 schemas, error table, and stream types. */

export const NanoId = z.string().regex(/^[A-Za-z0-9_-]{21}$/);
export const DealId = NanoId.brand<"DealId">();
export const VerificationId = NanoId.brand<"VerificationId">();
export const IsoDate = z.iso.datetime({ offset: false });
export const Cents = z.number().int().min(0).max(1_000_000_000);
export const PriceCents = z.number().int().min(MIN_PRICE_CENTS).max(MAX_PRICE_CENTS);
export const TicketEmail = z.string().trim().toLowerCase().max(254).email();
export const Provider = z.enum(["ticketmaster", "axs", "demo"]);
export const EmailKind = z.enum([
  "listing_receipt",
  "seller_transfer_accepted",
  "buyer_transfer_accepted",
]);
export const ResolvedReasonSchema = z.enum(RESOLVED_REASONS);
export const ResolvedTypeSchema = z.enum(RESOLVED_TYPES);
export const Hex32Schema = z.string().regex(/^0x[0-9a-f]{64}$/);
export const AddressSchema = z.string().regex(/^0x[0-9a-f]{40}$/);

export const EmailInput = z.discriminatedUnion("source", [
  z.strictObject({
    source: z.literal("eml"),
    file: z.instanceof(File).refine((file) => file.size > 0 && file.size <= MAX_EML_BYTES),
  }),
  z.strictObject({ source: z.literal("gmail"), messageId: z.string().regex(/^[0-9a-f]{10,24}$/) }),
  z.strictObject({ source: z.literal("demo"), sampleId: NanoId }),
]);

export const TicketView = z.strictObject({
  provider: Provider,
  eventName: z.string().max(200),
  eventDate: z.iso.date(),
  venue: z.string().max(200).nullable(),
  section: z.string().max(64),
  row: z.string().max(64),
  seat: z.string().max(64),
});

export const DealAction = z.enum([
  "fund",
  "cancel",
  "mark_transferred",
  "confirm_received",
  "claim",
  "finalize",
  "dispute",
  "refund_expired",
  "refund_buyer",
]);

export const Money = z.strictObject({
  priceCents: PriceCents,
  feeCents: Cents,
  sellerPayoutCents: Cents,
  comparisonFeeCents: Cents,
  savingsCents: Cents,
});

export const DealView = z.strictObject({
  id: DealId,
  status: z.enum(DEAL_STATUSES),
  viewerRole: z.enum(["seller", "buyer", "visitor"]),
  ticket: TicketView,
  sellerFirstName: z.string().max(64),
  sellerCompletedSwaps: z.number().int().min(0),
  isPublic: z.boolean(),
  transferWindowSeconds: z.number().int().min(60).max(86_400),
  money: Money,
  deadlines: z.strictObject({
    transferBy: IsoDate.nullable(),
    inspectBy: IsoDate.nullable(),
    refundableAt: IsoDate.nullable(),
    claimWindowEndsAt: IsoDate.nullable(),
  }),
  timeline: z.strictObject({
    openedAt: IsoDate.nullable(),
    fundedAt: IsoDate.nullable(),
    transferMarkedAt: IsoDate.nullable(),
    claimInitiatedAt: IsoDate.nullable(),
    resolvedAt: IsoDate.nullable(),
  }),
  transferTo: z.string().max(254).nullable(),
  transactionHash: Hex32Schema.nullable(),
  buyerDetailsMatch: z.boolean().nullable(),
  resolution: z.strictObject({ type: ResolvedTypeSchema, reason: ResolvedReasonSchema }).nullable(),
  actions: z.array(DealAction).max(9),
  claimAvailable: z.boolean(),
  cursor: z.number().int().min(0),
});
export type DealViewT = z.infer<typeof DealView>;

export const DealSummary = DealView.omit({
  transferTo: true,
  transactionHash: true,
  deadlines: true,
  timeline: true,
}).extend({
  nextDeadline: IsoDate.nullable(),
});
export type DealSummaryT = z.infer<typeof DealSummary>;

/** §4.2 error table. `message` is user-facing and must pass the copy rule (§6.4). */
const NoData = undefined;
const AtData = z.strictObject({ at: IsoDate });
const RetryAtData = z.strictObject({ retryAt: IsoDate });

export const ERROR_TABLE = {
  UNAUTHENTICATED: { status: 401, message: "Sign in to continue.", data: NoData },
  FORBIDDEN: { status: 403, message: "You can't do that on this deal.", data: NoData },
  NOT_FOUND: { status: 404, message: "We couldn't find that deal.", data: NoData },
  INPUT_INVALID: {
    status: 400,
    message: "Something in the form needs fixing.",
    data: z.strictObject({
      issues: z.array(z.strictObject({ path: z.string().max(200), message: z.string().max(500) })),
    }),
  },
  RATE_LIMITED: {
    status: 429,
    message: "Too many tries. Try again shortly.",
    data: RetryAtData,
  },
  EMAIL_UNREADABLE: { status: 422, message: "We couldn't read that email file.", data: NoData },
  EMAIL_SIGNATURE_INVALID: {
    status: 422,
    message: "This email was changed or forwarded. Use the original from your inbox.",
    data: NoData,
  },
  EMAIL_PROVIDER_UNSUPPORTED: {
    status: 422,
    message: "This email isn't from Ticketmaster or AXS.",
    data: NoData,
  },
  EMAIL_KIND_MISMATCH: {
    status: 422,
    message: "This is a different kind of ticket email.",
    data: z.strictObject({ expected: EmailKind, detected: EmailKind.nullable() }),
  },
  EMAIL_TICKET_UNSUPPORTED: {
    status: 422,
    message: "This ticket has no assigned seat. Seated tickets only for now.",
    data: NoData,
  },
  EMAIL_ALREADY_USED: { status: 409, message: "This email has already been used.", data: NoData },
  EVENT_IN_PAST: { status: 422, message: "This event has already happened.", data: NoData },
  VERIFICATION_EXPIRED: {
    status: 410,
    message: "That check expired. Upload the email again.",
    data: NoData,
  },
  SEAT_ALREADY_LISTED: {
    status: 409,
    message: "You already have a live link for this seat.",
    data: z.strictObject({ dealId: NanoId.nullable() }),
  },
  SEAT_ALREADY_SOLD: {
    status: 409,
    message: "This seat has already been sold through PassVouch.",
    data: NoData,
  },
  SEAT_IN_ESCROW: { status: 409, message: "Someone is already buying this seat.", data: NoData },
  DEAL_NOT_AVAILABLE: {
    status: 409,
    message: "This pass isn't available anymore.",
    data: NoData,
  },
  DEAL_RESERVED: {
    status: 409,
    message: "Someone is checking out right now. Try again in a moment.",
    data: RetryAtData,
  },
  CANNOT_BUY_OWN_DEAL: { status: 409, message: "You can't buy your own pass.", data: NoData },
  INSUFFICIENT_BALANCE: {
    status: 402,
    message: "Add money to your balance first.",
    data: z.strictObject({ balanceCents: Cents, neededCents: Cents }),
  },
  FAUCET_COOLDOWN: {
    status: 429,
    message: "You can add more test dollars later.",
    data: z.strictObject({ nextAvailableAt: IsoDate }),
  },
  FAUCET_BALANCE_CAP: {
    status: 409,
    message: "Your test balance is already full.",
    data: z.strictObject({ capCents: Cents }),
  },
  WRONG_STATE: {
    status: 409,
    message: "This deal has moved on. Refresh to see the latest.",
    data: z.strictObject({ status: z.enum(DEAL_STATUSES) }),
  },
  DEADLINE_PASSED: {
    status: 409,
    message: "The time for that has run out.",
    data: AtData,
  },
  DEADLINE_NOT_REACHED: {
    status: 409,
    message: "Not yet. You can do this after the timer ends.",
    data: AtData,
  },
  CLAIM_UNAVAILABLE: {
    status: 409,
    message: "Payout by email isn't available for this ticket seller.",
    data: NoData,
  },
  PROOF_EVENT_MISMATCH: {
    status: 422,
    message: "That email is for a different event.",
    data: NoData,
  },
  PROOF_RECIPIENT_MISMATCH: {
    status: 422,
    message: "That transfer went to a different person.",
    data: NoData,
  },
  PROOF_SEAT_MISMATCH: {
    status: 422,
    message: "That transfer is for a different seat.",
    data: NoData,
  },
  PROOF_TOO_EARLY: {
    status: 422,
    message: "That email is from before this deal was paid.",
    data: NoData,
  },
  PROOF_NOT_FOR_BUYER: {
    status: 422,
    message: "That email wasn't sent to the email you gave for this deal.",
    data: NoData,
  },
  PROOF_SEAT_MATCHES: {
    status: 422,
    message: "Your email shows the agreed seat, so there's nothing to dispute.",
    data: NoData,
  },
  PROOF_SENDER_MISMATCH: {
    status: 422,
    message: "That transfer came from someone else.",
    data: NoData,
  },
  PROOF_OTHER_DEAL: {
    status: 422,
    message: "That email belongs to another of your PassVouch deals.",
    data: NoData,
  },
  GMAIL_NOT_CONNECTED: {
    status: 409,
    message: "Connect Gmail to find the email automatically.",
    data: NoData,
  },
  GMAIL_MESSAGE_NOT_FOUND: {
    status: 404,
    message: "We couldn't find that email in Gmail.",
    data: NoData,
  },
  SERVICE_UNAVAILABLE: {
    status: 503,
    message: "We're having trouble right now. Your money is safe. Try again shortly.",
    data: z.strictObject({ retryAt: IsoDate.nullable() }),
  },
} as const;

export type ApiErrorCode = keyof typeof ERROR_TABLE;
// `Object.keys` is untyped; `ERROR_TABLE` is a const record keyed by `ApiErrorCode`
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
export const API_ERROR_CODES = Object.keys(ERROR_TABLE) as ApiErrorCode[];

export type ErrorData<C extends ApiErrorCode> = (typeof ERROR_TABLE)[C]["data"] extends z.ZodType
  ? z.infer<(typeof ERROR_TABLE)[C]["data"]>
  : undefined;

/** §4.5 stream and event types. */
export type DealEventType = (typeof DEAL_EVENT_TYPES)[number];

export const DEAL_EVENT_TYPES = [
  "listed",
  "opened",
  "funded",
  "buyer_verified",
  "buyer_mismatch",
  "transfer_marked",
  "claim_started",
  "proof_rejected",
  "dispute_proven",
  "released",
  "refunded",
  "cancelled",
  "payout_delayed",
] as const;

export const TERMINAL_EVENT_TYPES: readonly DealEventType[] = ["released", "refunded", "cancelled"];
export const VISITOR_HIDDEN_EVENT_TYPES: readonly DealEventType[] = [
  "proof_rejected",
  "buyer_mismatch",
  "payout_delayed",
];

export const EventActor = z.enum(["seller", "buyer", "keeper", "system", "external"]);
export type EventActorT = z.infer<typeof EventActor>;

export const DealEventPayloadSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("listed"), priceCents: PriceCents }),
  z.strictObject({ type: z.literal("opened") }),
  z.strictObject({ type: z.literal("funded"), transferBy: IsoDate }),
  z.strictObject({ type: z.literal("buyer_verified") }),
  z.strictObject({ type: z.literal("buyer_mismatch") }),
  z.strictObject({
    type: z.literal("transfer_marked"),
    inspectBy: IsoDate,
    refundableAt: IsoDate,
  }),
  z.strictObject({ type: z.literal("claim_started"), claimWindowEndsAt: IsoDate }),
  z.strictObject({
    type: z.literal("proof_rejected"),
    role: z.enum(["claim", "dispute"]),
    // `z.enum` needs a non-empty tuple of the `ERROR_TABLE` keys
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    code: z.enum(Object.keys(ERROR_TABLE) as [ApiErrorCode, ...ApiErrorCode[]]),
  }),
  z.strictObject({ type: z.literal("dispute_proven") }),
  z.strictObject({
    type: z.literal("released"),
    reason: z.enum(["buyer_confirmed", "claim_finalized"]),
    sellerPayoutCents: Cents,
    feeCents: Cents,
  }),
  z.strictObject({
    type: z.literal("refunded"),
    reason: z.enum([
      "seat_mismatch_proven",
      "transfer_window_expired",
      "inspect_window_expired",
      "seller_refunded",
    ]),
    refundCents: Cents,
  }),
  z.strictObject({ type: z.literal("cancelled"), reason: z.literal("seller_cancelled") }),
  z.strictObject({ type: z.literal("payout_delayed"), party: z.enum(["seller", "buyer"]) }),
]);
export type DealEventPayload = z.infer<typeof DealEventPayloadSchema>;

export interface DealEventView {
  seq: number;
  type: DealEventType;
  occurredAt: string;
  actor: EventActorT;
  payload: DealEventPayload;
}

export type StreamMessage =
  | { event: "snapshot"; id: `${number}`; data: { deal: DealViewT } }
  | { event: "deal_event"; id: `${number}`; data: { event: DealEventView; deal: DealViewT } }
  | { event: "stream_error"; data: { code: "NOT_FOUND" | "FORBIDDEN" } };

/** Faucet constants (§4.4). */
export const FAUCET_AMOUNT_CENTS = 100_000;
export const FAUCET_COOLDOWN_SECONDS = 600;
export const FAUCET_BALANCE_CAP_CENTS = 2_000_000;

const WalletView = z.strictObject({
  balanceCents: Cents,
  publicAddress: AddressSchema.nullable(),
  testMode: z.boolean(),
  faucet: z
    .strictObject({
      amountCents: Cents,
      nextAvailableAt: IsoDate.nullable(),
      capCents: Cents,
    })
    .nullable(),
});

const SeatOption = z.strictObject({
  index: z.number().int().min(0).max(7),
  section: z.string().max(64),
  row: z.string().max(64),
  seat: z.string().max(64),
  alreadyListed: z.boolean(),
});

const PricingPreview = z.strictObject({
  priceCents: PriceCents,
  feeCents: Cents,
  sellerPayoutCents: Cents,
  comparisonFeeCents: Cents,
  savingsCents: Cents,
});

const ClaimResult = z.union([
  z.strictObject({ status: z.literal("accepted"), deal: DealView }),
  z.strictObject({ status: z.literal("processing"), proofId: NanoId }),
]);

const DealIdInput = z.strictObject({ dealId: DealId });

/** Input and output schemas for every §4.3 procedure. */
export const procedureSchemas = {
  authMe: {
    input: z.strictObject({}),
    output: z.strictObject({
      user: z
        .strictObject({
          id: NanoId,
          name: z.string().max(200),
          email: z.string().max(254),
          image: z.string().max(2048).nullable(),
        })
        .nullable(),
      gmailConnected: z.boolean(),
      balanceReady: z.boolean(),
    }),
  },
  walletGet: { input: z.strictObject({}), output: WalletView },
  walletClaimTestnetFunds: { input: z.strictObject({}), output: WalletView },
  emailListGmailCandidates: {
    input: z.strictObject({ kind: EmailKind, dealId: DealId.optional() }),
    output: z.strictObject({
      items: z
        .array(
          z.strictObject({
            messageId: z.string().max(64),
            subject: z.string().max(300),
            fromName: z.string().max(200),
            receivedAt: IsoDate,
            provider: Provider,
          }),
        )
        .max(20),
    }),
  },
  dealsVerifyListingEmail: {
    input: z.strictObject({ email: EmailInput, priceCents: PriceCents.optional() }),
    output: z.strictObject({
      verificationId: VerificationId,
      ticket: TicketView.omit({ section: true, row: true, seat: true }),
      seats: z.array(SeatOption).min(1).max(8),
      expiresAt: IsoDate,
      pricing: z.strictObject({
        feeBps: z.literal(100),
        comparisonFeeBps: z.literal(3000),
        preview: PricingPreview.nullable(),
      }),
    }),
  },
  dealsCreate: {
    input: z.strictObject({
      verificationId: VerificationId,
      seatIndex: z.number().int().min(0).max(7),
      priceCents: PriceCents,
      isPublic: z.boolean().default(false),
      transferWindowSeconds: z.number().int().min(60).max(86_400).optional(),
    }),
    output: z.strictObject({ deal: DealView, shareUrl: z.string().url() }),
  },
  dealsGetById: { input: DealIdInput, output: DealView },
  dealsListMine: {
    input: z.strictObject({
      role: z.enum(["selling", "buying", "all"]).default("all"),
      state: z.enum(["active", "closed", "all"]).default("active"),
      cursor: z.string().max(64).optional(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    output: z.strictObject({
      items: z.array(DealSummary),
      nextCursor: z.string().max(64).nullable(),
    }),
  },
  dealsListPublic: {
    input: z.strictObject({
      query: z.string().trim().max(120).optional(),
      provider: z.enum(["all", "ticketmaster", "axs", "demo"]).default("all"),
      sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
      limit: z.number().int().min(1).max(50).default(24),
    }),
    output: z.strictObject({
      items: z.array(DealSummary),
    }),
  },
  dealsCancel: { input: DealIdInput, output: DealView },
  dealsFund: {
    input: z.strictObject({
      dealId: DealId,
      ticketEmail: TicketEmail,
      ticketEmailConfirm: TicketEmail,
    }),
    output: DealView,
  },
  dealsMarkTransferred: { input: DealIdInput, output: DealView },
  dealsConfirmReceived: { input: DealIdInput, output: DealView },
  dealsClaimWithProof: {
    input: z.strictObject({ dealId: DealId, email: EmailInput }),
    output: ClaimResult,
  },
  dealsFinalizeClaim: { input: DealIdInput, output: DealView },
  dealsDisputeWithProof: {
    input: z.strictObject({ dealId: DealId, email: EmailInput }),
    output: ClaimResult,
  },
  dealsRefundExpired: { input: DealIdInput, output: DealView },
  demoCreateSampleEmail: {
    input: z.strictObject({
      kind: EmailKind,
      dealId: DealId.optional(),
      variant: z.enum(["match", "wrong_seat"]).default("match"),
    }),
    output: z.strictObject({ sampleId: NanoId, fileName: z.string().max(120) }),
  },
} as const;
