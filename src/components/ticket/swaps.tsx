import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronRight, Clock, Ticket } from "lucide-react";

import { EventDate, stripColors } from "~/components/ticket/cards";
import { TicketPrint, ticketPalette } from "~/components/ticket/print";
import { roleLabel, statusTag } from "~/lib/deal-copy";
import { formatDeadline, formatSeatLine, ticketProvider } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { instantMs } from "~/lib/use-countdown";
import { cn } from "~/lib/utils";
import type { DealSummaryT } from "~/shared/schemas";

function nextStep(deal: DealSummaryT, now: number) {
  const { nextDeadline, status, viewerRole } = deal;
  const seller = viewerRole === "seller";
  if (status === "open") return deal.isPublic ? "Listed for sale" : "Link ready to share";
  if (status === "refundable") return seller ? "Refund the buyer" : "Refund available";
  if (!nextDeadline) return statusTag(status, viewerRole);
  const expired = instantMs(nextDeadline) <= now;
  if (status === "funded" && seller && !deal.buyerDetailsMatch) return "Check buyer details";
  if (status === "funded" && expired) return "Transfer deadline passed";
  if (status === "transferred" && expired) return "Inspection period ended";
  if (status === "claim_pending" && expired) return "Review period ended";
  const time = formatDeadline(nextDeadline, now);
  if (status === "funded") return seller ? `Send by ${time}` : `Transfer due by ${time}`;
  if (status === "transferred") return seller ? `Buyer checks by ${time}` : `Check by ${time}`;
  if (status === "claim_pending") return `Review ends ${time}`;
  return statusTag(status, viewerRole);
}

export function ActiveSwap({ deal, now }: { deal: DealSummaryT; now: number }) {
  const { ticket, viewerRole, status, money } = deal;
  const palette = ticketPalette(ticket.eventName);
  const Icon = deal.nextDeadline ? Clock : Ticket;
  const step = nextStep(deal, now);
  return (
    <li className="@container/card">
      <Link
        to="/t/$dealId"
        params={{ dealId: deal.id }}
        className={cn(
          "pv-press pv-focus group flex h-full flex-col overflow-clip rounded-[21px] shadow-[0_1px_1px_#0000000c,0_6px_15px_#0000000a] md:rounded-[26px]",
          palette.background,
          palette.foreground,
        )}
      >
        <div className="relative flex grow overflow-hidden">
          <TicketPrint
            title={ticket.eventName}
            className="absolute -top-1.5 -right-[22px] size-[136px] max-w-[37%] rotate-12 rounded-full @min-[470px]/card:-top-[13px] @min-[470px]/card:-right-5 @min-[470px]/card:size-[224px] @min-[470px]/card:max-w-[42%]"
          />
          <div className="relative flex min-h-[124px] w-full flex-col justify-between gap-1 py-[15px] ps-[18px] pe-[32%] text-sm leading-[1.42] [overflow-wrap:anywhere] @min-[470px]/card:min-h-[199px] @min-[470px]/card:py-6 @min-[470px]/card:ps-[26px] @min-[470px]/card:pe-[38%] @min-[470px]/card:text-base">
            <div className="flex flex-wrap items-center gap-x-[7px] font-[680]">
              {roleLabel(status, viewerRole)}
              <span className="h-3 w-px bg-current opacity-55" />
              {formatDollars(money.priceCents)}
              {ticket.provider === "demo" && !/\bdemo\b/i.test(ticket.eventName) ? (
                <span>Demo</span>
              ) : null}
            </div>
            <div>
              <h3 className="text-[23px] leading-[1.17] font-bold tracking-[-0.04em] @min-[470px]/card:text-[34px]">
                {ticket.eventName}
              </h3>
              <p className="mt-1 font-[590]">
                <EventDate ticket={ticket} />
                {ticket.venue ? (
                  <>
                    <span className="hidden @min-[470px]/card:inline"> / </span>
                    <span className="block @min-[470px]/card:inline">{ticket.venue}</span>
                  </>
                ) : null}
              </p>
              <span className="sr-only">
                {ticketProvider(ticket.provider)}, {formatSeatLine(ticket)}
              </span>
            </div>
          </div>
        </div>
        <div
          className={cn(
            "flex min-h-[46px] items-center gap-2 px-[18px] py-2 text-[15px] font-[660] group-hover:brightness-95 @min-[470px]/card:min-h-[62px] @min-[470px]/card:px-[26px] @min-[470px]/card:text-[17px]",
            stripColors[palette.variant],
            palette.variant === "flower" && "text-(--app-brick)",
          )}
        >
          <Icon aria-hidden className="size-[17px] shrink-0 @min-[470px]/card:size-5" />
          {step}
          <ArrowRight
            aria-hidden
            className="ms-auto size-[19px] shrink-0 @min-[470px]/card:size-[22px]"
          />
        </div>
      </Link>
    </li>
  );
}

export function PastSwap({ deal }: { deal: DealSummaryT }) {
  const { ticket, money, status, viewerRole } = deal;
  const result =
    status === "released" ? roleLabel(status, viewerRole) : statusTag(status, viewerRole);
  return (
    <li className="border-pv-line not-first:border-t">
      <Link
        to="/t/$dealId"
        params={{ dealId: deal.id }}
        className="pv-focus pv-press flex min-h-[66px] items-center gap-3 py-2 hover:bg-(--app-soft) max-[355px]:gap-2 md:min-h-[86px] md:gap-[17px]"
      >
        <TicketPrint
          title={ticket.eventName}
          className={cn(
            "size-[43px] shrink-0 rounded-[10px] md:size-[53px] md:rounded-xl",
            ticketPalette(ticket.eventName).background,
          )}
        />
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere] md:w-[26.6%] md:flex-none">
          <h3 className="leading-tight font-bold md:text-lg">{ticket.eventName}</h3>
          <p className="text-pv-muted mt-px text-sm md:text-[15px]">
            <EventDate ticket={ticket} />
            <span className="md:hidden"> / {result}</span>
            {ticket.provider === "demo" && !/\bdemo\b/i.test(ticket.eventName) ? " / Demo" : null}
          </p>
          <p className="mt-0.5 flex flex-wrap gap-x-2 text-sm leading-tight font-medium md:text-[15px]">
            <span>Sec {ticket.section}</span>
            <span>Row {ticket.row}</span>
            <span>Seat {ticket.seat}</span>
          </p>
        </div>
        <span className="hidden w-[22%] [overflow-wrap:anywhere] md:block">{ticket.venue}</span>
        <span className="text-pv-muted hidden md:inline">{result}</span>
        <strong className="ms-auto md:text-lg">{formatDollars(money.priceCents)}</strong>
        <ChevronRight aria-hidden className="text-pv-muted size-[18px] shrink-0" />
      </Link>
    </li>
  );
}
