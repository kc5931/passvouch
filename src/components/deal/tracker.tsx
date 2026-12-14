import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { EmailDialog } from "~/components/deal/email-dialog";
import { StepBar, TransferClock, activeInterval } from "~/components/deal/tracker-parts";
import type { DealActions } from "~/components/deal/use-deal-actions";
import { Button } from "~/components/ui/button";
import { ConfirmDialog } from "~/components/ui/dialog";
import { InlineError, LiveStatus } from "~/components/ui/status";
import { toApiFailure } from "~/lib/errors";
import { formatDeadline, formatSeatLine, PROVIDER_LABEL } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { keys } from "~/lib/queries";
import { useNow } from "~/lib/use-countdown";
import type { DealViewT } from "~/shared/schemas";

const PROVIDER_URL: Record<DealViewT["ticket"]["provider"], string | null> = {
  ticketmaster: "https://www.ticketmaster.com/",
  axs: "https://www.axs.com/",
  demo: null,
};

interface TrackerProps {
  deal: DealViewT;
  actions: DealActions;
  reconnecting: boolean;
}

function Heading({ title, body }: { title: string; body: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-[34px] leading-[1.08] font-extrabold tracking-[-0.05em] text-balance">
        {title}
      </h1>
      <p className="text-pv-lead text-pv-muted">{body}</p>
    </div>
  );
}

function ProviderLink({ provider }: { provider: DealViewT["ticket"]["provider"] }) {
  const href = PROVIDER_URL[provider];
  if (!href) return null;
  return (
    <a
      className="pv-focus pv-press rounded-pv-round border-pv-edge text-pv-body inline-flex min-h-[54px] items-center justify-center gap-2 border-[1.5px] px-[22px] font-bold"
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      Open {PROVIDER_LABEL[provider]}
      <ExternalLink aria-hidden className="size-[18px]" />
    </a>
  );
}

function Clock({ deal }: { deal: DealViewT }) {
  const queryClient = useQueryClient();
  const nowMs = useNow(5000);
  const interval = activeInterval(deal, nowMs);
  if (!interval) return null;
  return (
    <TransferClock
      interval={interval}
      onElapsed={() => void queryClient.invalidateQueries({ queryKey: keys.deal(deal.id) })}
    />
  );
}

function Reconnecting({ on }: { on: boolean }) {
  return on ? (
    <p className="text-pv-note text-pv-muted font-semibold">Reconnecting to your swap</p>
  ) : (
    <LiveStatus />
  );
}

function buyerHeading(deal: DealViewT): { title: string; body: string } {
  const seller = deal.sellerFirstName || "The seller";
  switch (deal.status) {
    case "funded":
      return {
        title: `Waiting for ${seller} to send it`,
        body: "Your payment is held. You'll get the ticket by email from the provider.",
      };
    case "transferred":
      return {
        title: "Check your ticket",
        body: "Open the provider's app, accept the transfer and confirm the seat.",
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
  const nowMs = useNow(30_000);
  const [confirming, setConfirming] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const can = (action: DealViewT["actions"][number]) => deal.actions.includes(action);
  const copy = buyerHeading(deal);
  const error = [actions.confirmReceived, actions.refundExpired, actions.finalizeClaim].find(
    (mutation) => mutation.isError,
  );
  return (
    <div className="flex flex-col gap-6">
      <Heading body={copy.body} title={copy.title} />
      <StepBar complete={false} />
      <Clock deal={deal} />
      <Reconnecting on={reconnecting} />
      <ul className="text-pv-note flex flex-col gap-2">
        <ChecklistItem text={formatSeatLine(deal.ticket)} />
        {deal.transferTo ? <ChecklistItem text={`Sent to ${deal.transferTo}`} /> : null}
        {deal.deadlines.transferBy && deal.status === "funded" ? (
          <ChecklistItem
            text={`Seller sends by ${formatDeadline(deal.deadlines.transferBy, nowMs)}`}
          />
        ) : null}
        <ChecklistItem
          text={`${formatDollars(deal.money.priceCents)} protected until you confirm`}
        />
      </ul>
      <div className="flex flex-col gap-3">
        {can("confirm_received") ? (
          <Button
            onClick={() => setConfirming(true)}
            variant={deal.status === "funded" ? "secondary" : "primary"}
          >
            Confirm tickets received
          </Button>
        ) : null}
        <ProviderLink provider={deal.ticket.provider} />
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
        {can("dispute") ? (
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
        title="Do you have the tickets?"
      />
      <EmailDialog
        dealId={deal.id}
        demoLabel="Try demo wrong-seat email"
        demoVariant="wrong_seat"
        description={`You bought ${formatSeatLine(deal.ticket)}. If the seat you received is different, leave an unaccepted transfer alone. If you already accepted it, upload the original acceptance email from the provider and you get a full refund.`}
        kind="buyer_transfer_accepted"
        mutation={actions.dispute}
        onOpenChange={setDisputing}
        open={disputing}
        title="Wrong seat?"
        uploadHint="The original email, as an .eml file."
        uploadTitle="Drop your acceptance email or choose a file"
      />
    </div>
  );
}

function ChecklistItem({ text }: { text: string }) {
  return (
    <li className="flex items-start gap-2">
      <Check aria-hidden className="text-pv-fern mt-0.5 size-4 shrink-0" />
      <span className="[overflow-wrap:anywhere]">{text}</span>
    </li>
  );
}

function sellerHeading(deal: DealViewT): { title: string; body: string } {
  switch (deal.status) {
    case "funded":
      return {
        title: "Send the ticket",
        body: "The buyer has paid. Send the seat in the provider's app, then tell us.",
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
    <div className="bg-pv-white ring-pv-line flex flex-col gap-3 rounded-[22px] p-4 ring-1">
      <p className="text-pv-note text-pv-muted">Send {seat} to</p>
      <p className="text-pv-body font-bold break-all select-all" data-testid="transfer-recipient">
        {value}
      </p>
      <Button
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
        {copied ? "Copied" : "Copy buyer's email"}
      </Button>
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
    return <CopyRecipient seat={`Seat ${deal.ticket.seat}`} value={deal.transferTo} />;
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
  const sendBlocked = deal.buyerDetailsMatch === false;
  return (
    <div className="flex flex-col gap-6">
      <Heading body={copy.body} title={copy.title} />
      <StepBar complete={false} />
      <Clock deal={deal} />
      <Reconnecting on={reconnecting} />
      <Recipient deal={deal} />
      <div className="flex flex-col gap-3">
        {can("mark_transferred") ? (
          <Button
            busy={actions.markTransferred.isPending}
            disabled={sendBlocked}
            onClick={() => actions.markTransferred.mutate()}
          >
            I sent the ticket
          </Button>
        ) : null}
        {can("claim") && deal.claimAvailable ? (
          <Button onClick={() => setUploading(true)} variant="secondary">
            Upload transfer confirmation email
          </Button>
        ) : null}
        {can("finalize") ? (
          <Button
            busy={actions.finalizeClaim.isPending}
            onClick={() => actions.finalizeClaim.mutate()}
          >
            Finalize payout
          </Button>
        ) : null}
        {can("refund_expired") ? (
          <Button
            busy={actions.refundExpired.isPending}
            onClick={() => actions.refundExpired.mutate()}
            variant="secondary"
          >
            Refund the buyer
          </Button>
        ) : null}
        {can("cancel") ? (
          <Button onClick={() => setRefunding(true)} variant="quiet">
            Cancel and refund the buyer
          </Button>
        ) : null}
        <ProviderLink provider={deal.ticket.provider} />
      </div>
      {error ? <InlineError message={toApiFailure(error.error).message} /> : null}
      <ConfirmDialog
        busy={actions.cancel.isPending}
        cancelLabel="Keep the swap"
        confirmLabel="Refund the buyer"
        description={`Refund the buyer ${formatDollars(deal.money.priceCents)}? You won't be paid for ${formatSeatLine(deal.ticket)}.`}
        onConfirm={() => actions.cancel.mutate()}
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
        title="Upload transfer confirmation"
        uploadHint="The original email, as an .eml file."
        uploadTitle="Drop the confirmation email or choose a file"
      />
    </div>
  );
}
