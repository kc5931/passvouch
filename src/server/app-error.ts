import { ERROR_TABLE } from "../shared/schemas";
import type { ApiErrorCode, ErrorData } from "../shared/schemas";

/** A typed §4.2 failure. The oRPC layer turns it into a structured error with the table status. */
export class AppError<C extends ApiErrorCode = ApiErrorCode> extends Error {
  readonly status: number;

  constructor(
    readonly code: C,
    readonly data?: ErrorData<C>,
  ) {
    super(ERROR_TABLE[code].message);
    this.name = "AppError";
    this.status = ERROR_TABLE[code].status;
  }
}

/** Error codes whose `data` is absent. */
export type DatalessCode = {
  [C in ApiErrorCode]: ErrorData<C> extends undefined ? C : never;
}[ApiErrorCode];

export function isDatalessCode(code: ApiErrorCode): code is DatalessCode {
  return ERROR_TABLE[code].data === undefined;
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

const REVERT_TO_CODE: Record<string, ApiErrorCode> = {
  InvalidState: "WRONG_STATE",
  DealNotFound: "WRONG_STATE",
  SeatInEscrow: "SEAT_IN_ESCROW",
  SeatAlreadySold: "SEAT_ALREADY_SOLD",
  EventAlreadyPassed: "EVENT_IN_PAST",
  TransferWindowClosed: "DEADLINE_PASSED",
  DeadlinePassed: "DEADLINE_PASSED",
  ChallengeWindowClosed: "DEADLINE_PASSED",
  DeadlineNotReached: "DEADLINE_NOT_REACHED",
  ChallengeWindowOpen: "DEADLINE_NOT_REACHED",
  EventMismatch: "PROOF_EVENT_MISMATCH",
  ProviderMismatch: "PROOF_EVENT_MISMATCH",
  RecipientMismatch: "PROOF_RECIPIENT_MISMATCH",
  ClaimSeatMismatch: "PROOF_SEAT_MISMATCH",
  EmailTooEarly: "PROOF_TOO_EARLY",
  EmailInFuture: "PROOF_TOO_EARLY",
  AcceptNullifierAlreadyUsed: "EMAIL_ALREADY_USED",
  NotDealRecipient: "PROOF_NOT_FOR_BUYER",
  SeatMatches: "PROOF_SEAT_MATCHES",
  NoSeatsProven: "PROOF_SEAT_MATCHES",
  SenderMismatch: "PROOF_SENDER_MISMATCH",
  SeatBelongsToOtherDeal: "PROOF_OTHER_DEAL",
  NotSeller: "FORBIDDEN",
  NotBuyer: "FORBIDDEN",
  SellerCannotBuy: "FORBIDDEN",
  ProofSubjectMismatch: "FORBIDDEN",
  InvalidProof: "EMAIL_SIGNATURE_INVALID",
  UnknownDkimDomain: "EMAIL_SIGNATURE_INVALID",
  DkimKeyNotRegistered: "EMAIL_SIGNATURE_INVALID",
  ProviderNotAllowedOnChain: "EMAIL_SIGNATURE_INVALID",
  ProofKindMismatch: "EMAIL_SIGNATURE_INVALID",
  ERC20InsufficientBalance: "INSUFFICIENT_BALANCE",
};

/** §4.2 "Contract revert to API code". Unknown reverts are unexpected and surface as unavailable. */
export function codeForRevert(revert: string): ApiErrorCode {
  return REVERT_TO_CODE[revert] ?? "SERVICE_UNAVAILABLE";
}
