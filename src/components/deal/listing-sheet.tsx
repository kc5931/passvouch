import { Link } from "@tanstack/react-router";
import { ArrowRight, Clock } from "lucide-react";
import { useState } from "react";

import { CopyValue } from "~/components/deal/tracker-copy";
import {
  bodyText,
  DealSheet,
  divider,
  Heading,
  textAction,
} from "~/components/deal/tracker-layout";
import { PriceLine } from "~/components/deal/tracker-parts";
import type { DealActions } from "~/components/deal/use-deal-actions";
import { TicketPrint, ticketPalette } from "~/components/ticket/print";
import { Button, buttonStyles } from "~/components/ui/button";
import { InlineError, LiveStatus } from "~/components/ui/status";
import { toApiFailure } from "~/lib/errors";
import {
  formatDeadline,
  formatEventDate,
  formatTransferWindow,
  PROVIDER_LABEL,
} from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { useNow, instantMs } from "~/lib/use-countdown";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

function ListingHeader({ deal }: { deal: DealViewT }) {
  const { ticket, money } = deal;
  const { background, foreground, variant } = ticketPalette(ticket.eventName);
  return (
    <header>
      <div
        className={cn(
          "relative overflow-hidden p-5 md:px-[30px] md:py-[26px]",
          background,
          foreground,
        )}
      >
        <TicketPrint
          title={ticket.eventName}
          variant={variant}
          className="absolute -end-[22px] bottom-[max(-51px,-13vw)] size-[min(142px,36vw)] md:-end-7 md:-bottom-16 md:size-[178px]"
        />
        <div className="relative flex max-w-[calc(100%_-_min(110px,28vw))] flex-col gap-[5px] leading-[1.38] md:max-w-[calc(100%_-_138px)]">
          <p className="text-[14px] font-[580] md:text-[15px]">
            {formatEventDate(ticket.eventDate).split(", ").slice(1).join(", ")} /{" "}
            {PROVIDER_LABEL[ticket.provider]}
          </p>
          <p className="text-2xl leading-[1.13] font-bold tracking-[-0.016em] md:text-[28px]">
            {ticket.eventName}
          </p>
          {ticket.venue ? (
            <p className="text-[15px] font-[540] md:text-base">{ticket.venue}</p>
          ) : null}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 bg-(--app-cream) px-5 py-[13px] font-[620] text-(--app-carbon) md:px-[30px] md:py-3.5 md:text-[17px]">
        <p>
          Sec {ticket.section}, Row {ticket.row}, Seat {ticket.seat}
        </p>
        <p className="shrink-0 text-[19px] leading-[1.13] font-[680] tracking-[-0.016em] md:text-[22px]">
          {formatDollars(money.priceCents)}
        </p>
      </div>
    </header>
  );
}

interface ListingProps {
  deal: DealViewT;
  actions: DealActions;
  shareUrl?: string;
}

function ViewSwap({ deal, quiet = false }: { deal: DealViewT; quiet?: boolean }) {
  return (
    <Link
      className={quiet ? buttonStyles("quiet", textAction) : buttonStyles()}
      params={{ dealId: deal.id }}
      to="/t/$dealId"
    >
      View swap {quiet ? null : <ArrowRight aria-hidden className="size-[18px]" />}
    </Link>
  );
}

function ListingTiming({ deal }: { deal: DealViewT }) {
  return (
    <div className={cn(divider, "flex flex-col gap-2.5")}>
      <dl>
        <PriceLine label="You receive" cents={deal.money.sellerPayoutCents} total />
      </dl>
      <p className={cn(bodyText, "flex items-center gap-2")}>
        <Clock aria-hidden className="text-pv-ink size-[18px] shrink-0" />
        Send within {formatTransferWindow(deal.transferWindowSeconds)} of payment.
      </p>
    </div>
  );
}

function UpdatedListing({ deal }: { deal: DealViewT }) {
  const { status, deadlines } = deal;
  const header = <ListingHeader deal={deal} />;
  const now = useNow();
  const sendBy =
    status === "funded" && deadlines.transferBy && instantMs(deadlines.transferBy) > now
      ? deadlines.transferBy
      : null;
  return (
    <DealSheet key="updated" deal={deal} header={header}>
      <div className="flex flex-col gap-[7px]">
        <Heading>
          {sendBy
            ? "Your buyer paid"
            : status === "cancelled"
              ? "Listing cancelled"
              : "Your swap changed"}
        </Heading>
        <p className={bodyText}>
          {sendBy
            ? "Open the swap to check the buyer’s email and transfer instructions."
            : "Open the swap for the latest details."}
        </p>
      </div>
      {sendBy ? (
        <p className="bg-pv-recess flex items-center gap-2 rounded-xl p-4 font-[620]">
          <Clock aria-hidden className="size-[18px]" />
          Send by{" "}
          <time className="ms-auto text-xl font-bold" dateTime={sendBy}>
            {formatDeadline(sendBy, now)}
          </time>
        </p>
      ) : null}
      <ViewSwap deal={deal} />
    </DealSheet>
  );
}

export function SellerListedPanel({ deal, actions, shareUrl }: ListingProps) {
  const [confirming, setConfirming] = useState(false);
  const { status, isPublic } = deal;
  const preparing = status === "pending_open";
  const reserved = status === "reserved";
  const header = <ListingHeader deal={deal} />;
  const canCancel = deal.actions.includes("cancel");
  if (!preparing && !reserved && status !== "open") return <UpdatedListing deal={deal} />;

  if (confirming && canCancel)
    return (
      <DealSheet key="cancel" deal={deal} header={header} onBack={() => setConfirming(false)}>
        <div className="flex flex-col gap-[7px]">
          <Heading>Cancel listing?</Heading>
          <p className={bodyText}>Your link will stop working and no one will be charged.</p>
        </div>
        {actions.cancel.isError ? (
          <InlineError message={toApiFailure(actions.cancel.error).message} />
        ) : null}
        <div className="flex flex-col gap-3">
          <Button busy={actions.cancel.isPending} onClick={() => actions.cancel.mutate()}>
            Cancel listing
          </Button>
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Keep listing
          </Button>
        </div>
      </DealSheet>
    );

  const heading = preparing
    ? "Preparing your link"
    : reserved
      ? "A buyer is checking out"
      : "Your link is ready";
  const url = shareUrl ?? `${window.location.origin}/t/${deal.id}`;
  const cancel = canCancel ? (
    <Button
      className={cn(textAction, "text-pv-muted")}
      variant="quiet"
      disabled={actions.cancel.isPending}
      onClick={() => setConfirming(true)}
    >
      Cancel listing
    </Button>
  ) : null;
  return (
    <DealSheet key="listed" deal={deal} header={header}>
      <div className="flex flex-col gap-[7px]">
        <Heading>{heading}</Heading>
        <p className={bodyText}>
          {reserved
            ? "Wait for payment before sending the ticket."
            : isPublic
              ? "Anyone can find this ticket in Browse or buy it with the link."
              : "Only people with this link can see the ticket."}
        </p>
      </div>
      <LiveStatus>{heading}</LiveStatus>
      {reserved ? <ListingTiming deal={deal} /> : null}
      {reserved && shareUrl ? <ViewSwap deal={deal} /> : null}
      <div className="flex flex-col gap-2.5">
        <CopyValue value={url} preparing={preparing} compact={reserved} />
      </div>
      {!reserved ? <ListingTiming deal={deal} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!reserved && shareUrl ? <ViewSwap deal={deal} quiet /> : null}
        {cancel}
      </div>
    </DealSheet>
  );
}
