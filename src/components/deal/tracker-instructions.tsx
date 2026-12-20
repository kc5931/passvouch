import { Mail } from "lucide-react";

import { Heading, bodyText } from "~/components/deal/tracker-layout";
import { duration } from "~/components/deal/tracker-parts";
import type { TransferTime } from "~/components/deal/tracker-parts";
import { useDemoAccess } from "~/lib/auth";
import { formatDeadline, PROVIDER_LABEL } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";
export function RefundTiming({ deal, time }: { deal: DealViewT; time: TransferTime }) {
  const { refundableAt } = deal.deadlines;
  if (!refundableAt || !["funded", "transferred"].includes(deal.status)) return null;
  const seller = deal.sellerFirstName || "the seller";
  const deadline = formatDeadline(refundableAt, time.nowMs, deal.ticket.provider === "demo");
  const wait = time.wait ? `the ${time.wait} wait` : "the waiting period";
  const condition = deal.claimAvailable ? ` unless ${seller} proves you accepted the ticket` : "";
  if (time.expired)
    return (
      <>
        You can request a refund after {wait}
        {condition}.
      </>
    );
  if (deal.status === "funded")
    return (
      <>
        If {deal.sellerFirstName || "the seller"} misses the deadline, you can request a refund at{" "}
        {deadline}
        {condition}.
      </>
    );
  return (
    <>
      If the ticket never arrives, you can request a refund at {deadline}
      {condition}.
    </>
  );
}

export function TransferInstructions({ deal, time }: { deal: DealViewT; time: TransferTime }) {
  const { ticket, status, money, transferTo } = deal;
  const seller = deal.sellerFirstName || "the seller";
  const demo = ticket.provider === "demo";
  const access = useDemoAccess();
  const provider = PROVIDER_LABEL[ticket.provider];
  const amount = formatDollars(money.priceCents);
  const inspection = duration(deal.timeline.transferMarkedAt, deal.deadlines.inspectBy, true);
  if (time.reviewEnded)
    return (
      <>
        <Heading>Review complete</Heading>
        <p className={bodyText}>
          The review ended without a verified seat mismatch. You or {seller} can now release the
          payment.
        </p>
      </>
    );
  if (status === "refundable")
    return (
      <>
        <Heading>Request a refund</Heading>
        <p className={bodyText}>
          If your ticket never arrived, you can get your full {amount} back.
        </p>
      </>
    );
  if (time.expired)
    return (
      <>
        <Heading>
          {status === "funded"
            ? "The transfer window ended"
            : `The ${inspection ?? "inspection"} window ended`}
        </Heading>
        <p className={bodyText}>
          Your {amount} is still on hold.{" "}
          {status === "funded"
            ? "If the ticket arrives, check the event, date and seat before accepting."
            : demo
              ? "Use the sample email to report a different seat."
              : "If you accepted a different seat, use your original acceptance email to report it."}
        </p>
      </>
    );
  if (status === "transferred")
    return (
      <>
        <Heading>Check the transfer</Heading>
        <p className={bodyText}>
          {demo
            ? `${seller} marked the demo ticket sent. Confirm to release test funds or report a wrong seat to try a refund.`
            : `Only accept in ${provider} if the event, date and seat match.`}
        </p>
      </>
    );
  return (
    <>
      <Heading>Waiting for {seller}</Heading>
      {demo ? (
        <p className={bodyText}>
          {access === "shared"
            ? "This demo won’t send a real email. Switch to Sam Seller to mark the ticket sent, or wait to try a refund."
            : "No email will be sent. Mark the ticket sent from the seller’s test account, or wait to try a refund."}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <p className={bodyText}>
              Watch for {ticket.provider === "axs" ? "an" : "a"} {provider} transfer
              {transferTo ? " at" : "."}
            </p>
            {transferTo ? (
              <p className="flex items-center gap-[9px] text-[17px] leading-[1.38] font-[650]">
                <Mail aria-hidden className="size-[19px] shrink-0" />
                <span>{transferTo}</span>
              </p>
            ) : null}
          </div>
          <p className={cn(bodyText, "pt-1.5")}>Check the event, date and seat before accepting.</p>
        </>
      )}
    </>
  );
}
