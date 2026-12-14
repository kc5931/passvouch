import { z } from "zod";

import { ERROR_TABLE, procedureSchemas } from "../shared/schemas";
import type { ApiErrorCode } from "../shared/schemas";
import { RPC_PREFIX } from "./handler";

type SchemaKey = keyof typeof procedureSchemas;

interface Operation {
  path: string;
  schema: SchemaKey;
  summary: string;
  auth: "required" | "optional";
  errors: readonly ApiErrorCode[];
}

const PROOF_ERRORS = [
  "CLAIM_UNAVAILABLE",
  "DEADLINE_PASSED",
  "EMAIL_ALREADY_USED",
  "EMAIL_KIND_MISMATCH",
  "EMAIL_PROVIDER_UNSUPPORTED",
  "EMAIL_SIGNATURE_INVALID",
  "EMAIL_TICKET_UNSUPPORTED",
  "EMAIL_UNREADABLE",
  "PROOF_EVENT_MISMATCH",
  "PROOF_NOT_FOR_BUYER",
  "PROOF_OTHER_DEAL",
  "PROOF_RECIPIENT_MISMATCH",
  "PROOF_SEAT_MATCHES",
  "PROOF_SEAT_MISMATCH",
  "PROOF_SENDER_MISMATCH",
  "PROOF_TOO_EARLY",
  "WRONG_STATE",
] as const satisfies readonly ApiErrorCode[];

const OPERATIONS: readonly Operation[] = [
  { path: "auth/me", schema: "authMe", summary: "Current user", auth: "optional", errors: [] },
  {
    path: "wallet/get",
    schema: "walletGet",
    summary: "Balance and faucet status",
    auth: "required",
    errors: ["SERVICE_UNAVAILABLE"],
  },
  {
    path: "wallet/claimTestnetFunds",
    schema: "walletClaimTestnetFunds",
    summary: "Add test dollars",
    auth: "required",
    errors: ["FAUCET_COOLDOWN", "FAUCET_BALANCE_CAP", "NOT_FOUND"],
  },
  {
    path: "email/listGmailCandidates",
    schema: "emailListGmailCandidates",
    summary: "Find ticket emails in Gmail",
    auth: "required",
    errors: ["GMAIL_NOT_CONNECTED"],
  },
  {
    path: "deals/verifyListingEmail",
    schema: "dealsVerifyListingEmail",
    summary: "Check a ticket receipt email",
    auth: "required",
    errors: ["EMAIL_ALREADY_USED", "EMAIL_SIGNATURE_INVALID", "EVENT_IN_PAST", "RATE_LIMITED"],
  },
  {
    path: "deals/create",
    schema: "dealsCreate",
    summary: "List a pass",
    auth: "required",
    errors: [
      "VERIFICATION_EXPIRED",
      "FORBIDDEN",
      "SEAT_ALREADY_LISTED",
      "SEAT_ALREADY_SOLD",
      "SEAT_IN_ESCROW",
      "EVENT_IN_PAST",
    ],
  },
  {
    path: "deals/getById",
    schema: "dealsGetById",
    summary: "Read a deal",
    auth: "optional",
    errors: ["NOT_FOUND"],
  },
  {
    path: "deals/listMine",
    schema: "dealsListMine",
    summary: "List my deals",
    auth: "required",
    errors: [],
  },
  {
    path: "deals/listPublic",
    schema: "dealsListPublic",
    summary: "Browse open public deals",
    auth: "optional",
    errors: [],
  },
  {
    path: "deals/cancel",
    schema: "dealsCancel",
    summary: "Cancel a listing or refund the buyer",
    auth: "required",
    errors: ["WRONG_STATE", "FORBIDDEN"],
  },
  {
    path: "deals/fund",
    schema: "dealsFund",
    summary: "Pay for a pass",
    auth: "required",
    errors: [
      "CANNOT_BUY_OWN_DEAL",
      "DEAL_NOT_AVAILABLE",
      "DEAL_RESERVED",
      "INSUFFICIENT_BALANCE",
      "EVENT_IN_PAST",
    ],
  },
  {
    path: "deals/markTransferred",
    schema: "dealsMarkTransferred",
    summary: "Mark the tickets as sent",
    auth: "required",
    errors: ["WRONG_STATE", "DEADLINE_PASSED", "FORBIDDEN"],
  },
  {
    path: "deals/confirmReceived",
    schema: "dealsConfirmReceived",
    summary: "Confirm the tickets arrived",
    auth: "required",
    errors: ["WRONG_STATE", "FORBIDDEN"],
  },
  {
    path: "deals/claimWithProof",
    schema: "dealsClaimWithProof",
    summary: "Seller claims payout with the transfer email",
    auth: "required",
    errors: PROOF_ERRORS,
  },
  {
    path: "deals/finalizeClaim",
    schema: "dealsFinalizeClaim",
    summary: "Finish a claim after its timer",
    auth: "required",
    errors: ["DEADLINE_NOT_REACHED", "WRONG_STATE"],
  },
  {
    path: "deals/disputeWithProof",
    schema: "dealsDisputeWithProof",
    summary: "Buyer disputes with the acceptance email",
    auth: "required",
    errors: PROOF_ERRORS,
  },
  {
    path: "deals/refundExpired",
    schema: "dealsRefundExpired",
    summary: "Refund after a timer ran out",
    auth: "required",
    errors: ["DEADLINE_NOT_REACHED", "WRONG_STATE"],
  },
  {
    path: "demo/createSampleEmail",
    schema: "demoCreateSampleEmail",
    summary: "Make a sample email (demo only)",
    auth: "required",
    errors: ["NOT_FOUND"],
  },
];

function jsonSchema(schema: z.ZodType, io: "input" | "output"): Record<string, unknown> {
  const { $schema: _unused, ...rest } = z.toJSONSchema(schema, {
    io,
    unrepresentable: "any",
  }) as Record<string, unknown>;
  return rest;
}

function errorSchema(code: ApiErrorCode): Record<string, unknown> {
  const { status, message, data } = ERROR_TABLE[code];
  return {
    description: `${message} (${status})`,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["json"],
          properties: {
            json: {
              type: "object",
              required: ["defined", "code", "status", "message"],
              properties: {
                defined: { type: "boolean" },
                code: { const: code },
                status: { const: status },
                message: { type: "string" },
                ...(data ? { data: jsonSchema(data as z.ZodType, "output") } : {}),
              },
            },
          },
        },
      },
    },
  };
}

function operationOf(operation: Operation): Record<string, unknown> {
  const schemas = procedureSchemas[operation.schema];
  const errors = new Set<ApiErrorCode>(operation.errors);
  errors.add("INPUT_INVALID");
  errors.add("SERVICE_UNAVAILABLE");
  if (operation.auth === "required") errors.add("UNAUTHENTICATED");
  return {
    operationId: operation.path.replace("/", "."),
    summary: operation.summary,
    ...(operation.auth === "required" ? { security: [{ session: [] }] } : {}),
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["json"],
            properties: { json: jsonSchema(schemas.input, "input") },
          },
        },
      },
    },
    responses: {
      "200": {
        description: "Success",
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["json"],
              properties: { json: jsonSchema(schemas.output, "output") },
            },
          },
        },
      },
      ...Object.fromEntries(
        [...errors].map((code) => [String(ERROR_TABLE[code].status), errorSchema(code)]),
      ),
    },
  };
}

/**
 * OpenAPI 3.1 description of the `/api/rpc` wire protocol, built from the Zod schemas.
 * `@orpc/openapi` is not installed, so this documents the RPC endpoints rather than serving REST
 * routes.
 */
export function buildOpenApiDocument(serverUrl: string): Record<string, unknown> {
  return {
    openapi: "3.1.0",
    info: {
      title: "PassVouch API",
      version: "1.0.0",
      description:
        'Each operation is a POST with the input wrapped as `{ "json": ... }`. Responses use the same wrapper. File uploads use multipart as described by the oRPC RPC protocol.',
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: { session: { type: "apiKey", in: "cookie", name: "pv.session_token" } },
    },
    paths: Object.fromEntries(
      OPERATIONS.map((operation) => [
        `${RPC_PREFIX}/${operation.path}`,
        { post: operationOf(operation) },
      ]),
    ),
  };
}
