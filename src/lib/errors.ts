import { ORPCError } from "@orpc/client";
import type { z } from "zod";

import { API_ERROR_CODES, ERROR_TABLE } from "~/shared/schemas";
import type { ApiErrorCode, ErrorData } from "~/shared/schemas";

export interface ApiFailure {
  code: ApiErrorCode | null;
  message: string;
  data: unknown;
}

export const GENERIC_ERROR = "Something went wrong. Try again.";
export const OFFLINE_ERROR =
  "We can't reach PassVouch right now. Check your connection and try again.";

function isApiErrorCode(code: string): code is ApiErrorCode {
  return API_ERROR_CODES.some((known) => known === code);
}

function parsedData(code: ApiErrorCode, raw: unknown): unknown {
  const schema: z.ZodType | undefined = ERROR_TABLE[code].data;
  if (!schema) return null;
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Maps a thrown value to curated copy. Raw response text and technical codes never reach the page. */
export function toApiFailure(error: unknown): ApiFailure {
  if (error instanceof ORPCError && isApiErrorCode(error.code))
    return {
      code: error.code,
      message: ERROR_TABLE[error.code].message,
      data: parsedData(error.code, error.data),
    };
  if (error instanceof TypeError) return { code: null, message: OFFLINE_ERROR, data: null };
  return { code: null, message: GENERIC_ERROR, data: null };
}

export function errorMessage(error: unknown): string {
  return toApiFailure(error).message;
}

/** Typed `data` for one specific error code, or `null` when the failure is something else. */
export function failureData<C extends ApiErrorCode>(
  failure: ApiFailure,
  code: C,
): ErrorData<C> | null {
  if (failure.code !== code) return null;
  // `parsedData` already validated this value with the schema for `code`
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return failure.data as ErrorData<C> | null;
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
