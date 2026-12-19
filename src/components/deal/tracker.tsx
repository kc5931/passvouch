import { ArrowRight, Check, Upload } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { EmailDialog } from "~/components/deal/email-dialog";
import { RefundTiming, TransferInstructions } from "~/components/deal/tracker-instructions";
import {
  bodyText,
  DealSheet,
  divider,
  Heading,
  noteText,
  ProviderLink,
  sectionTitle,
  textAction,
} from "~/components/deal/tracker-layout";
import type { TrackerProps } from "~/components/deal/tracker-layout";
import { Breakdown, Seats, TransferClock, useTransferTime } from "~/components/deal/tracker-parts";
import type { TransferTime } from "~/components/deal/tracker-parts";
import { Button } from "~/components/ui/button";
import { InlineError } from "~/components/ui/status";
import { toApiFailure } from "~/lib/errors";
import { PROVIDER_LABEL } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

export function BuyerTracker({ deal, actions, reconnecting }: TrackerProps) {
  const time = useTransferTime(deal);
  const [step, setStep] = useState<"track" | "pay" | "dispute">("track");
  const { money, status } = deal;

  const amount = formatDollars(money.priceCents);

  const canConfirm = deal.actions.includes("confirm_received");
  const canDispute = deal.actions.includes("dispute") && !time.reviewEnded;

  const reviewing = status === "claim_pending" && !time.reviewEnded;
  const pending =
    actions.confirmReceived.isPending ||
    actions.finalizeClaim.isPending ||
    actions.refundExpired.isPending ||
    actions.dispute.isPending;
  const back = () => setStep("track");
  const error = [actions.confirmReceived, actions.refundExpired, actions.finalizeClaim].find(
    (mutation) => mutation.isError,
  );
  const failure = error ? <InlineError message={toApiFailure(error.error).message} /> : null;
  if (step === "pay" && canConfirm)
    return (
      <ConfirmPayment
        deal={deal}
        actions={actions}
        reconnecting={reconnecting}
        back={back}
        failure={failure}
      />
    );
  if (step === "dispute" && canDispute)
    return (
      <EmailDialog
        key="dispute"
        deal={deal}
        time={time}
        mutation={actions.dispute}
        onBack={back}
        reconnecting={reconnecting}
      />
    );
  const pay = canConfirm ? (
    <Button disabled={pending} variant="secondary" onClick={() => setStep("pay")}>
      {status === "transferred" && !time.expired
        ? `Confirm and release ${amount}`
        : `Review ${amount} payment`}
      <ArrowRight aria-hidden className="size-[18px]" />
    </Button>
  ) : null;
  const dispute = canDispute ? (
    <Button
      disabled={pending}
      variant={reviewing ? "primary" : "quiet"}
      className={reviewing ? undefined : cn(textAction, "self-center")}
      onClick={() => setStep("dispute")}
    >
      Report a wrong seat {reviewing ? <Upload aria-hidden className="size-[18px]" /> : null}
    </Button>
  ) : null;

  if (reviewing)
    return (
      <BuyerReview
        deal={deal}
        time={time}
        reconnecting={reconnecting}
        pay={pay}
        dispute={dispute}
        failure={failure}
      />
    );
  return (
    <Inspection
      deal={deal}
      actions={actions}
      time={time}
      reconnecting={reconnecting}
      pay={pay}
      dispute={dispute}
      failure={failure}
      pending={pending}
    />
  );
}
function ConfirmPayment({
  deal,
  actions,
  reconnecting,
  back,
  failure,
}: TrackerProps & { back: () => void; failure: ReactNode }) {
  const { ticket, money } = deal;
  const provider = PROVIDER_LABEL[ticket.provider];
  const demo = ticket.provider === "demo";
  const amount = formatDollars(money.priceCents);
  return (
    <DealSheet
      key="pay"
      deal={deal}
      confirmTitle={`Release ${amount}?`}
      onBack={back}
      reconnecting={reconnecting}
    >
      <Seats ticket={ticket} />
      <p className={bodyText}>
        {demo
          ? "This releases the demo payment."
          : `Make sure the correct ticket is in your ${provider} account.`}{" "}
        You can’t undo this payment.
      </p>
      <Breakdown
        money={money}
        recipient={`${deal.sellerFirstName || "The seller"} receives`}
        payment
      />
      {failure}
      <div className="flex flex-col gap-3">
        <Button
          busy={actions.confirmReceived.isPending}
          onClick={() => actions.confirmReceived.mutate()}
        >
          Release {amount}
          <Check aria-hidden className="size-[18px]" />
        </Button>
        <Button variant="secondary" onClick={back}>
          Keep checking
        </Button>
      </div>
    </DealSheet>
  );
}
type BuyerContent = {
  deal: DealViewT;
  time: TransferTime;
  reconnecting: boolean;
  pay: ReactNode;
  dispute: ReactNode;
  failure: ReactNode;
};
function BuyerReview({ deal, time, reconnecting, pay, dispute, failure }: BuyerContent) {
  const { ticket } = deal;
  const provider = PROVIDER_LABEL[ticket.provider];
  const demo = ticket.provider === "demo";
  const seller = deal.sellerFirstName;
  return (
    <DealSheet key="review" deal={deal} reconnecting={reconnecting}>
      <TransferClock deal={deal} time={time} />
      <div className="flex flex-col gap-2">
        <Heading>Check the seat you ordered</Heading>
        <p className={bodyText}>
          {deal.sellerFirstName ? `${seller}’s` : "The seller’s"} email says you accepted the
          transfer. Compare the seat below with your{" "}
          {demo ? "demo ticket" : `ticket in ${provider}`}.
        </p>
      </div>
      <Seats ticket={ticket} />
      <ProviderLink provider={ticket.provider} />
      {dispute ? (
        <div className={cn(divider, "flex flex-col gap-2")}>
          <h3 className={sectionTitle}>I accepted a different seat</h3>
          <p className={noteText}>
            {demo ? "Try a demo wrong-seat email." : "Send your original acceptance email now."}{" "}
            {deal.sellerFirstName || "The seller"} can collect after the{" "}
            {time.reviewLength ? `${time.reviewLength} ` : ""}review unless we verify a mismatch in
            time.
          </p>
          {dispute}
        </div>
      ) : null}
      {pay ? (
        <div className={cn(divider, "flex flex-col gap-2")}>
          <h3 className={sectionTitle}>The seat matches</h3>
          {pay}
        </div>
      ) : null}
      {failure}
    </DealSheet>
  );
}
function Inspection({
  deal,
  actions,
  time,
  reconnecting,
  pay,
  dispute,
  failure,
  pending,
}: BuyerContent & TrackerProps & { pending: boolean }) {
  const { ticket, money, status } = deal;
  const amount = formatDollars(money.priceCents);
  const seller = deal.sellerFirstName || "the seller";
  const demo = ticket.provider === "demo";
  const provider = PROVIDER_LABEL[ticket.provider];
  const canRefund = deal.actions.includes("refund_expired");
  return (
    <DealSheet key={status} deal={deal} reconnecting={reconnecting}>
      <div className="flex flex-col gap-2.5">
        <TransferClock deal={deal} time={time} />
        {status === "funded" || status === "transferred" ? (
          <p className={cn(noteText, "text-[14px]")}>
            <RefundTiming deal={deal} time={time} />
          </p>
        ) : null}
      </div>
      <Seats ticket={ticket} />
      <div className="flex flex-col gap-[7px] pt-0.5">
        <TransferInstructions deal={deal} time={time} />
      </div>
      {canRefund ? (
        <Button
          busy={actions.refundExpired.isPending}
          disabled={pending}
          onClick={() => actions.refundExpired.mutate()}
        >
          Get my {amount} refund <ArrowRight aria-hidden className="size-[18px]" />
        </Button>
      ) : (
        <ProviderLink primary provider={ticket.provider} />
      )}
      <div className={cn(divider, "flex flex-col gap-3")}>
        {canRefund ? (
          <>
            <p className={bodyText}>
              {demo
                ? "You can still release the demo payment."
                : `If the ticket arrived, check the event, date and seat before accepting in ${provider}.`}
            </p>
            <ProviderLink provider={ticket.provider} />
          </>
        ) : (
          <p className={noteText}>
            {demo
              ? "Only release the test payment for the correct demo ticket."
              : status === "transferred" && !time.expired
                ? `Release the ${amount} to ${seller} once the ticket is in your ${provider} account.`
                : `Only release payment once the correct ticket is in your ${provider} account.`}
          </p>
        )}
        {pay}
        {deal.actions.includes("finalize") ? (
          <Button
            busy={actions.finalizeClaim.isPending}
            disabled={pending}
            variant="secondary"
            onClick={() => actions.finalizeClaim.mutate()}
          >
            Finish and release payment
          </Button>
        ) : null}
      </div>
      {dispute}
      {failure}
    </DealSheet>
  );
}
