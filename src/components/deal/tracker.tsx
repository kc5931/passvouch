import { ShieldCheck } from "lucide-react";
import { useState } from "react";

import { EmailDialog } from "~/components/deal/email-dialog";
import { Heading, ProviderLink, Reconnecting } from "~/components/deal/tracker-layout";
import type { TrackerProps } from "~/components/deal/tracker-layout";
import { StepBar, TransferClock } from "~/components/deal/tracker-parts";
import { Button } from "~/components/ui/button";
import { ConfirmDialog } from "~/components/ui/dialog";
import { InlineError, Overline } from "~/components/ui/status";
import { toApiFailure } from "~/lib/errors";
import { formatDeadline, formatSeatLine, PROVIDER_LABEL } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { instantMs, useNow } from "~/lib/use-countdown";
import type { DealViewT } from "~/shared/schemas";

function buyerHeading(deal: DealViewT): { title: string; body: string } {
  const seller = deal.sellerFirstName || "the seller";
  const isDemo = deal.ticket.provider === "demo";
  const providerTransfer = deal.ticket.provider === "axs" ? "an AXS" : "a Ticketmaster";
  switch (deal.status) {
    case "funded":
      return {
        title: `Waiting for ${seller}`,
        body: isDemo
          ? `This is a demo swap, so no real email goes to ${deal.transferTo ?? "your inbox"}. Switch to Sam Seller in the top bar to mark the ticket sent, or let the timer finish to test a refund.`
          : `Watch for ${providerTransfer} transfer email${deal.transferTo ? ` at ${deal.transferTo}` : ""}.`,
      };
    case "transferred":
      return {
        title: "Check your ticket",
        body: isDemo
          ? `${seller} marked ${formatSeatLine(deal.ticket)} sent in demo mode. Confirm to release test funds, or choose Wrong seat? to test a dispute refund.`
          : `Check ${formatSeatLine(deal.ticket)} in ${PROVIDER_LABEL[deal.ticket.provider]} before accepting. Confirm here only after you receive the ticket.`,
      };
    case "refundable":
      return {
        title: "You can ask for a refund",
        body: "The ticket didn't arrive in time. You can still confirm it if it shows up.",
      };
    case "claim_pending":
      return {
        title: "Your seller sent a confirmation email",
        body: "Check your ticket. If everything is right, confirm it or wait for the review to finish.",
      };
    default:
      return {
        title: "Ready to finish",
        body: "The review ended with no problems reported. You can still confirm the ticket.",
      };
  }
}

export function BuyerTracker({ deal, actions, reconnecting }: TrackerProps) {
  const nowMs = useNow();
  const [confirming, setConfirming] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const can = (action: DealViewT["actions"][number]) => deal.actions.includes(action);
  const copy = buyerHeading(deal);
  const { transferBy, refundableAt } = deal.deadlines;
  const waiting = deal.status === "funded";
  const expired = waiting && transferBy && nowMs >= instantMs(transferBy);
  const amount = formatDollars(deal.money.priceCents);
  const reviewing = deal.status === "claim_pending" && deal.deadlines.claimWindowEndsAt;
  const reviewEnded = reviewing && nowMs >= instantMs(reviewing);
  const error = [actions.confirmReceived, actions.refundExpired, actions.finalizeClaim].find(
    (mutation) => mutation.isError,
  );
  return (
    <div className="flex flex-col gap-6">
      <StepBar complete={false} />
      <Overline className="text-pv-action">Buying</Overline>
      <Heading
        body={expired ? "Your payment stays on hold during the waiting period." : copy.body}
        title={expired ? "The transfer window ended" : copy.title}
      />
      <TransferClock deal={deal} nowMs={nowMs} />
      <Reconnecting on={reconnecting} />
      {waiting ? (
        <div className="text-pv-note bg-pv-mint flex items-start gap-3 rounded-[14px] p-4">
          <ShieldCheck aria-hidden className="text-pv-fern size-5 shrink-0" />
          <p>
            {expired && refundableAt
              ? `You can request your full ${amount} refund at ${formatDeadline(refundableAt, nowMs)}.`
              : transferBy
                ? `Your ${amount} stays on hold until you confirm the seat, and refunds automatically if the ticket does not arrive by ${formatDeadline(transferBy, nowMs)}.`
                : `Your ${amount} stays on hold until you confirm the seat.`}
          </p>
        </div>
      ) : null}
      <div className="flex flex-col gap-3">
        {waiting ? <ProviderLink primary provider={deal.ticket.provider} /> : null}
        {can("confirm_received") ? (
          <Button
            onClick={() => setConfirming(true)}
            variant={deal.status === "funded" ? "secondary" : "primary"}
          >
            Confirm ticket received
          </Button>
        ) : null}
        {!waiting ? <ProviderLink provider={deal.ticket.provider} /> : null}
        {can("finalize") ? (
          <Button
            busy={actions.finalizeClaim.isPending}
            onClick={() => actions.finalizeClaim.mutate()}
            variant="secondary"
          >
            Finish and release payment
          </Button>
        ) : null}
        {can("refund_expired") ? (
          <Button
            busy={actions.refundExpired.isPending}
            onClick={() => actions.refundExpired.mutate()}
            variant="secondary"
          >
            Get my refund
          </Button>
        ) : null}
        {can("dispute") && !reviewEnded ? (
          <Button onClick={() => setDisputing(true)} variant="quiet">
            Wrong seat?
          </Button>
        ) : null}
      </div>
      {error ? <InlineError message={toApiFailure(error.error).message} /> : null}
      <ConfirmDialog
        busy={actions.confirmReceived.isPending}
        confirmLabel="Release payment"
        description={`This releases ${formatDollars(deal.money.priceCents)} to ${deal.sellerFirstName || "the seller"} for ${formatSeatLine(deal.ticket)}. It can't be undone.`}
        onConfirm={() => actions.confirmReceived.mutate()}
        onOpenChange={setConfirming}
        open={confirming}
        title="Do you have the ticket?"
      />
      <EmailDialog
        dealId={deal.id}
        demoLabel="Try demo wrong-seat email"
        demoVariant="wrong_seat"
        description={`${reviewing ? `Send your email by ${formatDeadline(reviewing, nowMs)}. ` : ""}You bought ${formatSeatLine(deal.ticket)}. If the seat you received is different, leave an unaccepted transfer alone. If you already accepted it, upload the original acceptance email so we can check the seat and refund you if it differs.`}
        kind="buyer_transfer_accepted"
        mutation={actions.dispute}
        onOpenChange={setDisputing}
        open={disputing && !reviewEnded && can("dispute")}
        title="Wrong seat?"
        uploadHint="The original email, as an .eml file."
        uploadTitle="Drop your acceptance email or choose a file"
      />
    </div>
  );
}
