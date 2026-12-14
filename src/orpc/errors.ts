import { ORPCError } from "@orpc/server";
import { z } from "zod";

import { AppError } from "../server/app-error";

const ValidationData = z.object({
  issues: z.array(
    z.object({ message: z.string().optional(), path: z.array(z.unknown()).readonly().optional() }),
  ),
});

type ValidationIssue = z.infer<typeof ValidationData>["issues"][number];

function issuePath(path: readonly unknown[] | undefined): string {
  return (path ?? [])
    .map((segment) =>
      typeof segment === "object" && segment !== null && "key" in segment
        ? String(segment.key)
        : String(segment),
    )
    .join(".")
    .slice(0, 200);
}

function validationIssues(error: ORPCError<string, unknown>): ValidationIssue[] | null {
  if (error.code !== "BAD_REQUEST") return null;
  const parsed = ValidationData.safeParse(error.data);
  return parsed.success ? parsed.data.issues : null;
}

export function toOrpcError(error: AppError): ORPCError<string, unknown> {
  return new ORPCError(error.code, {
    status: error.status,
    message: error.message,
    data: error.data,
    cause: error,
  });
}

/**
 * Turns server failures into the §4.2 structured errors. Input validation failures become
 * `INPUT_INVALID`. Anything unrecognised passes through and surfaces as an internal error.
 */
export function normalizeError(error: unknown): unknown {
  if (error instanceof AppError) return toOrpcError(error);
  if (!(error instanceof ORPCError)) return error;
  const issues = validationIssues(error);
  if (!issues) return error;
  return toOrpcError(
    new AppError("INPUT_INVALID", {
      issues: issues.slice(0, 20).map((issue) => ({
        path: issuePath(issue.path),
        message: (issue.message ?? "Invalid value").slice(0, 500),
      })),
    }),
  );
}
