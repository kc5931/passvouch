import { ShieldCheck, Ticket, UserRound } from "lucide-react";
import { Temporal } from "temporal-polyfill";

import { stripColors } from "~/components/ticket/cards";
import { hasTicketArt, TicketPrint, ticketPalette } from "~/components/ticket/print";
import { formatEventDate, pluralize, ticketProvider } from "~/lib/format";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

type TicketInfo = DealViewT["ticket"];

function CalendarStub({ date }: { date: string }) {
  const event = Temporal.PlainDate.from(date);
  return (
    <time
      dateTime={date}
      className="flex w-[26%] shrink-0 flex-col items-center justify-center border-s border-dashed border-current/45 bg-white/10 py-4 font-bold"
    >
      <span className="text-center text-[13px] tracking-[0.06em] uppercase md:text-base">
        {event.toLocaleString("en-US", { weekday: "short" })},{" "}
        {event.toLocaleString("en-US", { month: "short" })}
      </span>
      <span className="text-[48px] leading-none tracking-[-0.055em] md:text-[68px]">
        {event.day}
      </span>
      <span className="text-[15px] md:text-lg">{event.year}</span>
    </time>
  );
}

function Receipt({ ticket, short = false }: { ticket: TicketInfo; short?: boolean }) {
  const demo = ticket.provider === "demo";
  const Icon = demo ? Ticket : ShieldCheck;
  const text = demo
    ? "Demo ticket"
    : short
      ? "Receipt verified"
      : `${ticketProvider(ticket.provider)} receipt verified`;
  return (
    <span className="flex items-center gap-[5px] text-sm leading-tight font-[650] tracking-[-0.015em] md:text-[17px]">
      <Icon aria-hidden className="size-4 shrink-0 md:size-[18px]" />
      {text}
    </span>
  );
}

function SeatBand({ ticket }: { ticket: TicketInfo }) {
  return (
    <dl
      className={cn(
        "grid grid-cols-3 divide-x divide-current/20 py-[15px] text-center md:py-[22px]",
        stripColors[ticketPalette(ticket.eventName).variant],
      )}
    >
      {(["section", "row", "seat"] as const).map((field) => (
        <div key={field} className="min-w-0 px-1">
          <dt className="text-xs font-[650] tracking-[0.065em] uppercase md:text-[13px]">
            {field}
          </dt>
          <dd className="mt-1 text-[26px] leading-none font-bold tracking-[-0.035em] [overflow-wrap:anywhere] md:text-[34px]">
            {ticket[field]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function SellerHistory({ deal }: { deal: DealViewT }) {
  const { sellerFirstName, sellerCompletedSwaps: completed } = deal;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-4 text-[15px] md:pt-6 md:text-base">
      <div className="flex min-w-0 items-center gap-2.5 font-bold tracking-tight [overflow-wrap:anywhere] md:gap-3">
        <span className="grid size-[37px] shrink-0 place-items-center rounded-xl bg-(--app-glass) text-(--app-lilac) md:size-[42px]">
          <UserRound aria-hidden className="size-[18px] md:size-5" />
        </span>
        <span>Sold by {sellerFirstName || "a fan"}</span>
      </div>
      <p className="text-pv-muted">
        {completed ? pluralize(completed, "completed swap") : "No completed swaps yet"}
      </p>
    </div>
  );
}

export function OfferTicket({ deal, reserved = false }: { deal: DealViewT; reserved?: boolean }) {
  const { ticket } = deal;
  const palette = ticketPalette(ticket.eventName);
  const printed = hasTicketArt(ticket.eventName);
  return (
    <div className="min-w-0">
      <div
        className={cn(
          "overflow-clip rounded-[21px] shadow-[0_1px_2px_#0000000c,0_4px_11px_#0000000a]",
          palette.background,
          palette.foreground,
        )}
      >
        <div className="relative flex overflow-hidden">
          {printed ? (
            <TicketPrint
              title={ticket.eventName}
              className="absolute top-1/2 -right-5 size-[138px] max-w-[37%] -translate-y-1/2 md:size-[210px]"
            />
          ) : null}
          <div
            className={cn(
              "relative flex min-w-0 flex-1 flex-col justify-between gap-[15px] p-[18px] [overflow-wrap:anywhere] md:gap-9 md:px-[27px] md:py-[33px]",
              printed ? "pe-[32%] md:pe-[34%]" : "min-h-[130px] md:min-h-[187px]",
            )}
          >
            <Receipt ticket={ticket} />
            <div>
              <h2 className="text-2xl leading-[1.18] font-bold tracking-[-0.04em] md:text-[33px]">
                {ticket.eventName}
              </h2>
              <div className="mt-1 text-[15px] leading-[1.4] font-[550] md:mt-[7px] md:text-[17px]">
                {printed ? (
                  <time dateTime={ticket.eventDate}>{formatEventDate(ticket.eventDate)}</time>
                ) : null}
                {ticket.venue ? <p>{ticket.venue}</p> : null}
              </div>
            </div>
          </div>
          {!printed ? <CalendarStub date={ticket.eventDate} /> : null}
        </div>
        <SeatBand ticket={ticket} />
      </div>
      {!reserved ? <SellerHistory deal={deal} /> : null}
    </div>
  );
}

export function CompactOffer({ deal }: { deal: DealViewT }) {
  const { ticket, sellerFirstName, sellerCompletedSwaps } = deal;
  const palette = ticketPalette(ticket.eventName);
  return (
    <div className="grid gap-2 md:hidden">
      <div
        className={cn(
          "overflow-clip rounded-[21px] shadow-[0_1px_2px_#0000000c,0_4px_11px_#0000000a]",
          palette.background,
          palette.foreground,
        )}
      >
        <div className="relative overflow-hidden py-2.5 ps-[88px] pe-4 text-sm leading-[1.4] [overflow-wrap:anywhere]">
          <TicketPrint
            title={ticket.eventName}
            className="absolute top-1/2 -left-[7px] size-[84px] -translate-y-1/2"
          />
          <h2 className="mb-0.5 text-[19px] leading-tight font-bold tracking-[-0.03em]">
            {ticket.eventName}
          </h2>
          <time className="font-semibold" dateTime={ticket.eventDate}>
            {formatEventDate(ticket.eventDate)}
          </time>
          {ticket.venue ? <p>{ticket.venue}</p> : null}
        </div>
        <div
          className={cn(
            "flex flex-wrap justify-between gap-2 px-[18px] py-2.5 text-[15px] font-[650] leading-snug tracking-tight [overflow-wrap:anywhere]",
            stripColors[palette.variant],
          )}
        >
          <span>Section {ticket.section}</span>
          <span>Row {ticket.row}</span>
          <span>Seat {ticket.seat}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 text-sm">
        <span className="text-(--app-ok)">
          <Receipt ticket={ticket} short />
        </span>
        <p className="text-pv-muted [overflow-wrap:anywhere]">
          {sellerFirstName || "Seller"} has{" "}
          {sellerCompletedSwaps
            ? pluralize(sellerCompletedSwaps, "completed swap")
            : "no completed swaps yet"}
        </p>
      </div>
    </div>
  );
}
