import { Check, Info } from "lucide-react";
import type { ReactNode } from "react";

import { CopyValue } from "~/components/deal/tracker-copy";
import {
  bodyText,
  DealSheet,
  destructive,
  divider,
  Heading,
  noteText,
  ProviderLink,
  sectionTitle,
} from "~/components/deal/tracker-layout";
import type { TrackerProps } from "~/components/deal/tracker-layout";
import { Breakdown, duration, Seats } from "~/components/deal/tracker-parts";
import type { TransferTime } from "~/components/deal/tracker-parts";
import { Button } from "~/components/ui/button";
import { PROVIDER_LABEL } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";
export function Review({ deal, time }: { deal: DealViewT; time: TransferTime }) {
  const review = time.reviewLength ? `${time.reviewLength} review` : "review";
  if (time.reviewEnded)
    return (
      <>
        <div className="flex flex-col gap-2">
          <Heading>Your payout is ready</Heading>
          <p className={bodyText}>
            The {review} ended without a verified seat mismatch. Finalize to receive the money in
            your PassVouch balance.
          </p>
        </div>
        <Breakdown money={deal.money} recipient="You receive" />
      </>
    );
  return (
    <>
      <div className="flex flex-col gap-2">
        <Heading>Buyer review in progress</Heading>
        <p className={bodyText}>
          Your acceptance email passed our checks. The buyer can report a different seat during the{" "}
          {review}.
        </p>
      </div>
      <p className="bg-pv-recess flex gap-2.5 rounded-2xl p-3.5 text-[15px] font-[460]">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        If we verify a mismatch, we refund the buyer in full. Otherwise, finalize your payout here
        after the review.
      </p>
    </>
  );
}

export function RefundReview({
  deal,
  reconnecting,
  back,
  refund,
  failure,
}: {
  deal: DealViewT;
  reconnecting: boolean;
  back: () => void;
  refund: TrackerProps["actions"]["cancel"];
  failure: ReactNode;
}) {
  const { ticket, money } = deal;
  const provider = PROVIDER_LABEL[ticket.provider];
  const demo = ticket.provider === "demo";
  const amount = formatDollars(money.priceCents);
  return (
    <DealSheet
      key="refund"
      deal={deal}
      confirmTitle="Refund the buyer?"
      onBack={back}
      reconnecting={reconnecting}
    >
      <Seats ticket={ticket} />
      <p className={bodyText}>
        The buyer gets the full {amount} back. You won’t be paid. This can’t be undone
        {demo ? "." : ` and won’t cancel a ${provider} transfer.`}
      </p>
      {failure}
      <div className="flex flex-col gap-3">
        <Button
          className={destructive}
          variant="secondary"
          busy={refund.isPending}
          onClick={() => refund.mutate()}
        >
          Refund {amount}
        </Button>
        <Button onClick={back}>Keep the swap</Button>
      </div>
    </DealSheet>
  );
}
export function Unavailable({
  deal,
  time,
  missed,
  refundButton,
}: {
  deal: DealViewT;
  time: TransferTime;
  missed: boolean;
  refundButton: ReactNode;
}) {
  const { status, money } = deal;
  const amount = formatDollars(money.priceCents);
  return (
    <>
      {" "}
      {missed ? (
        <>
          <div className="flex flex-col gap-2">
            <Heading>
              {status === "refundable"
                ? "The buyer can get a refund"
                : status === "transferred"
                  ? "The inspection window ended"
                  : "The transfer window ended"}
            </Heading>
            <p className={bodyText}>
              {status === "funded" ? "Don’t send the ticket. " : ""}You can refund the buyer now.{" "}
              {status === "refundable"
                ? "They can also request a refund."
                : `They can request a refund after the ${time.wait ?? "required"} wait.`}
            </p>
          </div>
          {refundButton}
        </>
      ) : null}
      {!missed ? (
        <>
          <div className="flex flex-col gap-2">
            <Heading>Don’t send the ticket</Heading>
            <p className={bodyText}>
              {deal.buyerDetailsMatch === false
                ? "The buyer’s details don’t match, so we can’t verify the transfer email."
                : "Wait until we verify the buyer’s transfer email."}
            </p>
          </div>
          <p className={bodyText}>
            You can close this swap by returning the full {amount} to the buyer.
          </p>
          {refundButton}
        </>
      ) : null}
    </>
  );
}
export function SendTicket({
  deal,
  transferTo,
  pending,
  actions,
}: Pick<TrackerProps, "actions" | "deal"> & { transferTo: string; pending: boolean }) {
  const { ticket } = deal;
  const provider = PROVIDER_LABEL[ticket.provider];
  const demo = ticket.provider === "demo";
  return (
    <>
      <div className="flex flex-col gap-[13px]">
        <div className="flex flex-col gap-2">
          <Heading>{demo ? "Send the demo ticket" : `Transfer in ${provider}`}</Heading>
          <p className={bodyText}>
            {demo
              ? "The buyer paid with test dollars. Mark the ticket sent to continue the demo."
              : `Send seat ${ticket.seat} to the buyer’s email.`}
          </p>
        </div>
        <CopyValue email value={transferTo} />
        <ProviderLink provider={ticket.provider} primary />
      </div>
      {deal.actions.includes("mark_transferred") ? (
        <div className={cn(divider, "flex flex-col gap-3")}>
          <div className="flex flex-col gap-1">
            <h3 className={sectionTitle}>Mark the ticket sent</h3>
            <p className={noteText}>This starts the buyer’s time to check the ticket.</p>
          </div>
          <Button
            disabled={pending}
            busy={actions.markTransferred.isPending}
            variant={demo ? "primary" : "secondary"}
            onClick={() => actions.markTransferred.mutate()}
          >
            I sent the ticket <Check aria-hidden className="size-[18px]" />
          </Button>
        </div>
      ) : null}
    </>
  );
}
export function SentTicket({ deal }: { deal: DealViewT }) {
  const { transferTo } = deal;
  const inspectionLength = duration(deal.timeline.transferMarkedAt, deal.deadlines.inspectBy);
  return (
    <div className="flex flex-col gap-[9px]">
      <Heading>Waiting for the buyer</Heading>
      <p className={bodyText}>
        You marked the ticket sent.{" "}
        {inspectionLength
          ? `The buyer has ${inspectionLength} to check it and confirm here.`
          : "The buyer can check it and confirm here."}
      </p>
      {deal.buyerDetailsMatch && transferTo ? (
        <>
          <h3 className="text-[15px] font-[620]">Transfer email</h3>
          <CopyValue email value={transferTo} />
        </>
      ) : null}
    </div>
  );
}
