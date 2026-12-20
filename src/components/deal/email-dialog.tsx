import { Clock } from "lucide-react";

import {
  bodyText,
  DealSheet,
  divider,
  Heading,
  noteText,
  textAction,
} from "~/components/deal/tracker-layout";
import { Seats, TransferClock } from "~/components/deal/tracker-parts";
import type { TransferTime } from "~/components/deal/tracker-parts";
import type { DealActions } from "~/components/deal/use-deal-actions";
import { EmailSource } from "~/components/email/email-source";
import type { EmailPick } from "~/components/email/email-source";
import { Button } from "~/components/ui/button";
import { LiveStatus } from "~/components/ui/status";
import { useDemoAccess } from "~/lib/auth";
import { toApiFailure } from "~/lib/errors";
import { formatDeadline, PROVIDER_LABEL } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

interface EmailDialogProps {
  deal: DealViewT;
  time: TransferTime;
  mutation: DealActions["claim"];
  onBack: () => void;
  reconnecting: boolean;
}

export function EmailDialog({ deal, time, mutation, onBack, reconnecting }: EmailDialogProps) {
  const seller = deal.viewerRole === "seller";
  const personal = useDemoAccess() === "personal";
  const { ticket, deadlines } = deal;
  const provider = PROVIDER_LABEL[ticket.provider];
  const reviewing = deal.status === "claim_pending";
  const deadline = seller ? deadlines.refundableAt : reviewing ? deadlines.claimWindowEndsAt : null;
  const processing = mutation.data?.status === "processing";
  const busy = mutation.isPending || processing;
  const failure = mutation.isError ? toApiFailure(mutation.error).message : null;
  const amount = formatDollars(deal.money.priceCents);

  function pick(email: EmailPick) {
    mutation.mutate(email, {
      onSuccess: (result) => result.status === "accepted" && onBack(),
    });
  }

  function back() {
    if (!mutation.isPending) mutation.reset();
    onBack();
  }

  return (
    <DealSheet deal={deal} onBack={back} reconnecting={reconnecting}>
      {reviewing ? <TransferClock deal={deal} time={time} /> : null}
      <div className="flex flex-col gap-2">
        {!seller ? <p className="text-[15px] font-[630]">Seat you ordered</p> : null}
        <Seats ticket={ticket} />
      </div>
      <div className="flex flex-col gap-2">
        <Heading>
          {seller
            ? personal
              ? "Use sample acceptance email"
              : "Upload acceptance email"
            : "Report a wrong seat"}
        </Heading>
        <p className={bodyText}>
          {ticket.provider === "demo"
            ? seller
              ? "Use a demo acceptance email to show the buyer accepted the ticket."
              : "Use a demo wrong-seat email to try a refund."
            : seller
              ? `Use the original ${provider} email saying the buyer accepted your transfer. The email saying you sent it won’t work.`
              : `Don’t accept a different seat. If you already did, choose the original ${provider} email showing which seat you accepted.`}
        </p>
      </div>
      {seller && deadline ? (
        <p className="flex items-center gap-2 text-[15px] font-[630]">
          <Clock aria-hidden className="size-[18px] shrink-0" /> We must verify it before{" "}
          {formatDeadline(deadline, time.nowMs)}
        </p>
      ) : null}
      {!seller ? (
        <p className="text-[15px] font-[610]">
          We’ll refund {amount} if we verify a mismatch
          {deadline
            ? ` before ${formatDeadline(deadline, time.nowMs)}. The clock keeps running during verification.`
            : "."}
        </p>
      ) : null}
      <LiveStatus>{busy ? "Checking your email" : ""}</LiveStatus>
      <EmailSource
        busy={busy}
        dealId={deal.id}
        demoLabel={seller ? "Try demo acceptance email" : "Try demo wrong-seat email"}
        demoVariant={seller ? "match" : "wrong_seat"}
        error={failure}
        hint="Original .eml file up to 2 MB"
        kind={seller ? "seller_transfer_accepted" : "buyer_transfer_accepted"}
        onSelect={pick}
        title={busy ? "Checking your email" : "Choose an email file"}
      />
      {processing ? (
        <p className={noteText}>
          This can take a minute. You can close this and we’ll update the page.
        </p>
      ) : null}
      {seller ? (
        <p className={cn(noteText, divider)}>
          After verification, the buyer can report a different seat. Your payout stays on hold
          during review.
        </p>
      ) : null}
      <Button variant="quiet" className={cn(textAction, "self-center")} onClick={back}>
        {reviewing ? "Back to review" : "Back to transfer"}
      </Button>
    </DealSheet>
  );
}
