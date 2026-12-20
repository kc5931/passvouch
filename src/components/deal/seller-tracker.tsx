import { ArrowRight, Upload } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { EmailDialog } from "~/components/deal/email-dialog";
import {
  SendTicket,
  SentTicket,
  Unavailable,
  Review,
  RefundReview,
} from "~/components/deal/seller-steps";
import {
  DealSheet,
  destructive,
  divider,
  noteText,
  sectionTitle,
  textAction,
} from "~/components/deal/tracker-layout";
import type { TrackerProps } from "~/components/deal/tracker-layout";
import { PriceLine, Seats, TransferClock, useTransferTime } from "~/components/deal/tracker-parts";
import type { TransferTime } from "~/components/deal/tracker-parts";
import { Button } from "~/components/ui/button";
import { InlineError } from "~/components/ui/status";
import { useDemoAccess } from "~/lib/auth";
import { toApiFailure } from "~/lib/errors";
import { formatDeadline, PROVIDER_LABEL } from "~/lib/format";
import { instantMs } from "~/lib/use-countdown";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

export function SellerTracker({ deal, actions, reconnecting }: TrackerProps) {
  const personal = useDemoAccess() === "personal";
  const [step, setStep] = useState<"track" | "upload" | "refund">("track");
  const time = useTransferTime(deal);
  const { deadlines } = deal;

  const can = (action: DealViewT["actions"][number]) => deal.actions.includes(action);
  const refund = can("refund_expired") ? actions.refundExpired : actions.cancel;
  const canRefund = can("cancel") || can("refund_expired");
  const canUpload =
    can("claim") &&
    deal.claimAvailable &&
    (!deadlines.refundableAt || time.nowMs < instantMs(deadlines.refundableAt));

  const pending =
    actions.markTransferred.isPending ||
    actions.finalizeClaim.isPending ||
    refund.isPending ||
    actions.claim.isPending;
  const error = [actions.markTransferred, actions.finalizeClaim, refund].find(
    (mutation) => mutation.isError,
  );
  const failure = error ? <InlineError message={toApiFailure(error.error).message} /> : null;
  const back = () => setStep("track");
  if (step === "upload" && canUpload)
    return (
      <EmailDialog
        key="upload"
        deal={deal}
        time={time}
        mutation={actions.claim}
        onBack={back}
        reconnecting={reconnecting}
      />
    );
  if (step === "refund" && canRefund)
    return (
      <RefundReview
        deal={deal}
        reconnecting={reconnecting}
        back={back}
        refund={refund}
        failure={failure}
      />
    );
  const { missed, blocked, sending } = sellerState(deal, time);
  const claim = canUpload ? (
    <Button
      disabled={pending}
      variant={sending || blocked ? "quiet" : missed ? "secondary" : "primary"}
      className={sending || blocked ? textAction : undefined}
      onClick={() => setStep("upload")}
    >
      {personal ? "Use sample acceptance email" : "Upload acceptance email"}
      {sending || blocked || personal ? null : <Upload aria-hidden className="size-[18px]" />}
    </Button>
  ) : null;
  const refundButton = canRefund ? (
    <Button
      disabled={pending}
      variant={missed || blocked ? "primary" : "quiet"}
      className={missed || blocked ? undefined : cn(textAction, destructive)}
      onClick={() => setStep("refund")}
    >
      {missed || blocked ? (
        <>
          Review refund <ArrowRight aria-hidden className="size-[18px]" />
        </>
      ) : (
        "Refund buyer"
      )}
    </Button>
  ) : null;
  return (
    <SellerContent
      deal={deal}
      actions={actions}
      time={time}
      reconnecting={reconnecting}
      claim={claim}
      refundButton={refundButton}
      failure={failure}
      pending={pending}
    />
  );
}
function SellerContent({
  deal,
  actions,
  time,
  reconnecting,
  claim,
  refundButton,
  failure,
  pending,
}: TrackerProps & {
  time: TransferTime;
  claim: ReactNode;
  refundButton: ReactNode;
  failure: ReactNode;
  pending: boolean;
}) {
  const { ticket, status, transferTo, money, deadlines } = deal;
  const provider = PROVIDER_LABEL[ticket.provider];
  const demo = ticket.provider === "demo";
  const { missed, blocked, sending } = sellerState(deal, time);
  const isReview = status === "claim_pending" || status === "claim_finalizable";
  const checking = status === "transferred" && !missed;
  const claimDeadline = deadlines.refundableAt
    ? formatDeadline(deadlines.refundableAt, time.nowMs)
    : null;
  return (
    <DealSheet key={status} deal={deal} reconnecting={reconnecting}>
      <TransferClock deal={deal} time={time} />
      <Seats ticket={ticket} />
      {isReview ? <Review deal={deal} time={time} /> : null}
      {missed || blocked ? (
        <Unavailable deal={deal} time={time} missed={missed} refundButton={refundButton} />
      ) : null}
      {sending && transferTo ? (
        <SendTicket deal={deal} transferTo={transferTo} pending={pending} actions={actions} />
      ) : null}
      {checking ? <SentTicket deal={deal} /> : null}
      {claim && !sending ? (
        <div className={cn(divider, "flex flex-col gap-2.5")}>
          {!blocked ? (
            <h3 className={sectionTitle}>
              {missed ? "If the buyer already accepted" : "If the buyer hasn’t confirmed here"}
            </h3>
          ) : null}
          <p className={noteText}>
            {demo
              ? "Use a demo acceptance email to try a review."
              : `${blocked ? "If the buyer already accepted the transfer, use" : "Upload"} the original ${provider} email showing they accepted.`}{" "}
            {claimDeadline && !blocked
              ? `We must verify it before ${claimDeadline} to start a review.`
              : null}
          </p>
          {claim}
        </div>
      ) : null}
      {deal.actions.includes("finalize") ? (
        <Button
          disabled={pending}
          busy={actions.finalizeClaim.isPending}
          onClick={() => actions.finalizeClaim.mutate()}
        >
          Finalize payout <ArrowRight aria-hidden className="size-[18px]" />
        </Button>
      ) : null}
      {!missed && !blocked && !time.reviewEnded ? (
        <dl className={divider}>
          <PriceLine label="Payout after the 1% fee" cents={money.sellerPayoutCents} total />
        </dl>
      ) : null}
      {!blocked && !missed && (refundButton || (sending && claim)) ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-x-4 gap-y-6",
            sending && claim && refundButton ? "justify-between" : "justify-center",
          )}
        >
          {sending ? claim : null}
          {refundButton}
        </div>
      ) : null}
      {failure}
    </DealSheet>
  );
}
function sellerState(deal: DealViewT, time: TransferTime) {
  const missed = time.expired || deal.status === "refundable";
  const blocked =
    !missed && deal.status === "funded" && (!deal.buyerDetailsMatch || !deal.transferTo);
  const sending = !blocked && !missed && deal.status === "funded";
  return { missed, blocked, sending };
}
