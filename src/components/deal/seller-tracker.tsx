import { Check, Copy, Mail, Send } from "lucide-react";
import { useState } from "react";

import { EmailDialog } from "~/components/deal/email-dialog";
import { Heading, ProviderLink, Reconnecting } from "~/components/deal/tracker-layout";
import type { TrackerProps } from "~/components/deal/tracker-layout";
import { StepBar, TransferClock } from "~/components/deal/tracker-parts";
import { Button } from "~/components/ui/button";
import { ConfirmDialog } from "~/components/ui/dialog";
import { InlineError, Overline, LiveStatus } from "~/components/ui/status";
import { toApiFailure } from "~/lib/errors";
import { formatSeatLine } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { instantMs, useNow } from "~/lib/use-countdown";
import type { DealViewT } from "~/shared/schemas";

function sellerHeading(deal: DealViewT): { title: string; body: string } {
  const isDemo = deal.ticket.provider === "demo";
  switch (deal.status) {
    case "funded":
      return {
        title: "Send the ticket",
        body: isDemo
          ? "The buyer paid with test dollars. Select I sent the ticket below to continue the demo, or upload a demo acceptance email."
          : "The buyer has paid. Transfer the ticket in the ticket app, then mark it sent here.",
      };
    case "transferred":
      return {
        title: "Waiting for the buyer",
        body: "They are checking the ticket. Your payout follows their confirmation.",
      };
    case "refundable":
      return {
        title: "Time ran out",
        body: "The buyer can now get a refund. You can also refund them yourself.",
      };
    case "claim_pending":
      return {
        title: "Checking your email",
        body: "If nobody reports a problem before the review ends, you get paid.",
      };
    default:
      return {
        title: "Ready to finish",
        body: "The review ended with no problems reported. Finish to get paid.",
      };
  }
}

function CopyRecipient({ value, seat }: { value: string; seat: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setFailed(false);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-pv-note font-semibold">{seat}</p>
      <div className="bg-pv-recess flex items-center gap-3 rounded-[14px] py-2 ps-4 pe-2">
        <p
          className="text-pv-body min-w-0 flex-1 font-bold break-all select-all"
          data-testid="transfer-recipient"
        >
          {value}
        </p>
        <Button
          className="text-pv-note md:text-pv-note min-h-11 shrink-0 px-3"
          aria-label="Copy buyer's email"
          icon={
            copied ? (
              <Check aria-hidden className="size-4" />
            ) : (
              <Copy aria-hidden className="size-4" />
            )
          }
          onClick={() => void copy()}
          variant="secondary"
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <LiveStatus>{copied ? "Email copied" : ""}</LiveStatus>
      {failed ? (
        <p className="text-pv-note text-pv-muted">
          Couldn't copy. Select the email above and copy it.
        </p>
      ) : null}
    </div>
  );
}

function Recipient({ deal }: { deal: DealViewT }) {
  if (deal.status !== "funded" && deal.status !== "transferred") return null;
  if (deal.buyerDetailsMatch === true && deal.transferTo)
    return (
      <CopyRecipient
        seat={
          deal.status === "funded"
            ? `Send seat ${deal.ticket.seat} to this email`
            : "Transfer email"
        }
        value={deal.transferTo}
      />
    );
  if (deal.buyerDetailsMatch === false)
    return <InlineError message="The buyer's details don't match. Don't send the ticket." />;
  return (
    <p className="text-pv-note text-pv-muted font-semibold">We're checking the buyer's details</p>
  );
}

export function SellerTracker({ deal, actions, reconnecting }: TrackerProps) {
  const [uploading, setUploading] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const can = (action: DealViewT["actions"][number]) => deal.actions.includes(action);
  const copy = sellerHeading(deal);
  const error = [
    actions.markTransferred,
    actions.finalizeClaim,
    actions.refundExpired,
    actions.cancel,
  ].find((mutation) => mutation.isError);
  const nowMs = useNow();
  const expired =
    deal.status === "funded" &&
    deal.deadlines.transferBy !== null &&
    nowMs >= instantMs(deal.deadlines.transferBy);
  const sendBlocked = deal.buyerDetailsMatch !== true || !deal.transferTo;
  const refund = can("refund_expired") ? actions.refundExpired : actions.cancel;
  return (
    <div className="flex flex-col gap-6">
      <StepBar complete={false} />
      <Overline className="text-pv-action">Selling</Overline>
      <Heading
        body={
          expired
            ? "Do not send the ticket. The waiting period for a refund has started."
            : sendBlocked && deal.status === "funded"
              ? "Wait for the buyer's verified email before sending the ticket."
              : copy.body
        }
        title={expired ? "The transfer window ended" : copy.title}
      />
      <TransferClock deal={deal} nowMs={nowMs} />
      <Reconnecting on={reconnecting} />
      {!expired ? <Recipient deal={deal} /> : null}
      <div className="flex flex-col gap-3">
        {can("mark_transferred") && !expired && !sendBlocked ? (
          <Button
            busy={actions.markTransferred.isPending}
            icon={<Send aria-hidden className="size-5" />}
            onClick={() => actions.markTransferred.mutate()}
          >
            I sent the ticket
          </Button>
        ) : null}
        {can("claim") && deal.claimAvailable ? (
          <UploadButton onClick={() => setUploading(true)} />
        ) : null}
        {can("finalize") ? (
          <Button
            busy={actions.finalizeClaim.isPending}
            onClick={() => actions.finalizeClaim.mutate()}
          >
            Finalize payout
          </Button>
        ) : null}
        {!expired && !sendBlocked && deal.status === "funded" ? (
          <ProviderLink provider={deal.ticket.provider} />
        ) : null}
        {can("cancel") || can("refund_expired") ? (
          <Button onClick={() => setRefunding(true)} variant="caution">
            Refund buyer
          </Button>
        ) : null}
        <div className="border-pv-line text-pv-fern text-pv-note flex justify-between gap-2 border-t pt-4 font-bold">
          <span>You receive after the 1% fee</span>
          {formatDollars(deal.money.sellerPayoutCents)}
        </div>
      </div>
      {error ? <InlineError message={toApiFailure(error.error).message} /> : null}
      <ConfirmDialog
        busy={refund.isPending}
        cancelLabel="Keep the swap"
        confirmLabel="Refund the buyer"
        description={`You won't be paid for ${formatSeatLine(deal.ticket)}. This can't be undone.`}
        onConfirm={() => refund.mutate()}
        onOpenChange={setRefunding}
        open={refunding}
        title={`Refund the buyer ${formatDollars(deal.money.priceCents)}?`}
      />
      <EmailDialog
        dealId={deal.id}
        demoLabel="Try demo transfer email"
        demoVariant="match"
        description="Upload the original email saying the buyer accepted the ticket. Sending it alone isn't enough."
        kind="seller_transfer_accepted"
        mutation={actions.claim}
        onOpenChange={setUploading}
        open={uploading}
        title="Upload acceptance email"
        uploadHint="The original email, as an .eml file."
        uploadTitle="Drop the confirmation email or choose a file"
      />
    </div>
  );
}

function UploadButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="flex flex-col gap-1">
      <Button icon={<Mail aria-hidden className="size-5" />} onClick={onClick} variant="secondary">
        Upload acceptance email
      </Button>
      <p className="text-pv-small text-pv-muted">
        Only needed if the buyer has not confirmed after accepting
      </p>
    </div>
  );
}
