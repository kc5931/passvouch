import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { TicketPrint, ticketPalette } from "~/components/ticket/print";
import { formatEventDate, ticketProvider } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealSummaryT } from "~/shared/schemas";

type TicketInfo = DealSummaryT["ticket"];
function Details({ ticket }: { ticket: TicketInfo }) {
  return (
    <span>
      Sec {ticket.section}, Row {ticket.row}, Seat {ticket.seat}
    </span>
  );
}

export function HomeTicket({ deal, second = false }: { deal: DealSummaryT; second?: boolean }) {
  const { ticket, money } = deal;
  const date = formatEventDate(ticket.eventDate).replace(/^[^,]+, /, "");
  return (
    <Link
      to="/t/$dealId"
      params={{ dealId: deal.id }}
      className={cn(
        "pv-focus pv-press group @container flex min-w-0 flex-col overflow-hidden rounded-[22px] shadow-[0_5px_15px_rgb(0_0_0/0.045)] md:rounded-[25px]",
        second ? "bg-(--app-peacock) text-(--app-cream)" : "bg-(--app-salmon) text-(--app-carbon)",
      )}
    >
      <div className="relative isolate flex min-h-[111px] flex-1 flex-col justify-between gap-2.5 overflow-hidden px-[18px] pe-[29%] pt-4 pb-4 @min-[424px]:min-h-[185px] @min-[424px]:px-[26px] @min-[424px]:py-[26px] @min-[424px]:pe-[34%]">
        <TicketPrint
          title={ticket.eventName}
          variant={second ? "sun" : "flower"}
          className={cn(
            "absolute -z-10 size-[35cqw] @min-[424px]:size-[40cqw]",
            second ? "-end-[3%] -bottom-[11%]" : "-end-[3.5%] top-1/2 -translate-y-1/2",
          )}
        />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-[1.38] font-[580] @min-[424px]:text-[17px]">
          <time dateTime={ticket.eventDate}>{date}</time>
          <span className="border-s border-current/25 ps-2 leading-none">
            {ticketProvider(ticket.provider)}
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-[5px] [overflow-wrap:anywhere] @min-[424px]:gap-2">
          <h2 className="text-[22px] leading-[1.1] font-[680] tracking-[-0.022em] text-pretty @min-[424px]:text-[31px]">
            {ticket.eventName}
          </h2>
          {ticket.venue ? (
            <p className="text-sm leading-[1.35] font-[540] @min-[424px]:text-[17px]">
              {ticket.venue}
            </p>
          ) : null}
        </div>
      </div>
      <div
        className={cn(
          "flex min-h-[46px] items-center justify-between gap-2 px-[18px] py-2 text-[15px] leading-tight font-[610] [overflow-wrap:anywhere] @min-[424px]:min-h-[59px] @min-[424px]:px-[26px] @min-[424px]:text-[17px]",
          second
            ? "bg-(--app-pistachio) text-(--app-peacock)"
            : "bg-(--app-cream) text-(--app-brick)",
        )}
      >
        <Details ticket={ticket} />
        <span className="flex shrink-0 items-center gap-2 text-[21px] font-[680] tracking-[-0.02em] @min-[424px]:text-[25px]">
          {formatDollars(money.priceCents)}{" "}
          <ArrowRight
            aria-hidden
            className="size-[18px] motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 @min-[424px]:size-[22px]"
          />
        </span>
      </div>
    </Link>
  );
}

export function OtherTicket({ deal }: { deal: DealSummaryT }) {
  const { ticket, money } = deal;
  const { background } = ticketPalette(ticket.eventName);
  const date = formatEventDate(ticket.eventDate).replace(/^[^,]+, /, "");
  return (
    <Link
      to="/t/$dealId"
      params={{ dealId: deal.id }}
      className="pv-focus pv-press hover:bg-pv-recess flex min-h-[70px] items-center gap-[10px] rounded-[14px] md:min-h-[88px] md:gap-4"
    >
      <TicketPrint
        title={ticket.eventName}
        className={cn(
          "size-[52px] shrink-0 overflow-hidden rounded-[12px] md:size-16 md:rounded-[15px]",
          background,
        )}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 [overflow-wrap:anywhere]">
        <h3 className="text-[17px] leading-tight font-[660] tracking-[-0.015em] md:text-[21px]">
          {ticket.eventName}
        </h3>
        <p className="text-pv-muted text-sm font-[480] md:text-base">
          <time dateTime={ticket.eventDate}>{date}</time> / {ticketProvider(ticket.provider)}
        </p>
        <p className="text-pv-muted text-sm md:hidden">
          <Details ticket={ticket} />
        </p>
      </div>
      <div className="hidden w-[32%] min-w-0 flex-col gap-[5px] [overflow-wrap:anywhere] md:flex">
        {ticket.venue ? (
          <p className="text-[17px] leading-tight font-[570]">{ticket.venue}</p>
        ) : null}
        <p className="text-pv-muted">
          <Details ticket={ticket} />
        </p>
      </div>
      <span className="flex shrink-0 items-center gap-2 text-xl font-[680] tracking-[-0.016em] md:gap-4 md:text-[25px]">
        {formatDollars(money.priceCents)}
        <ArrowRight aria-hidden className="size-[18px] md:size-[22px]" />
      </span>
    </Link>
  );
}
