import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronRight, LockKeyhole, MailCheck, ShieldCheck } from "lucide-react";

import { TicketPrint, ticketPalette } from "~/components/ticket/print";
import { buttonStyles } from "~/components/ui/button";
import { formatEventDate, formatSeatLine, ticketProvider, ticketSummaryLabel } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealSummaryT } from "~/shared/schemas";

type Ticket = DealSummaryT["ticket"];

export const stripColors = {
  flower: "bg-(--app-cream) text-(--app-carbon)",
  sun: "bg-(--app-pistachio) text-(--app-peacock)",
  star: "bg-(--app-sky) text-(--app-royal)",
  wave: "bg-(--app-rose) text-(--app-carbon)",
  orbit: "bg-(--app-pistachio) text-(--app-carbon)",
};

export function EventDate({ ticket }: { ticket: Ticket }) {
  return (
    <time dateTime={ticket.eventDate}>
      {formatEventDate(ticket.eventDate).split(", ").slice(1).join(", ")}
    </time>
  );
}

// The feed has no performance ID. A date alone cannot distinguish matinee and evening shows.
const SHOW_TIME =
  /\b(?:(?:0?[1-9]|1[0-2])(?::[0-5]\d)?\s*[ap]\.?m\.?|(?:[01]\d|2[0-3]):[0-5]\d)\b/i;

function sameShow(a: Ticket, b: Ticket) {
  return (
    Boolean(a.venue?.trim()) &&
    a.provider === b.provider &&
    a.venue === b.venue &&
    a.eventDate === b.eventDate &&
    a.eventName === b.eventName &&
    SHOW_TIME.test(a.eventName)
  );
}

function groupSeats(items: DealSummaryT[]) {
  const groups: { first: DealSummaryT; seats: DealSummaryT[] }[] = [];
  for (const deal of items) {
    const previous = groups.at(-1);
    if (previous && sameShow(previous.first.ticket, deal.ticket)) previous.seats.push(deal);
    else groups.push({ first: deal, seats: [deal] });
  }
  return groups;
}

function SeatRow({ deal, multiple }: { deal: DealSummaryT; multiple: boolean }) {
  const { ticket, money } = deal;
  const price = formatDollars(money.priceCents);
  return (
    <li className="border-current/20 not-first:border-t">
      <Link
        className={cn(
          "pv-focus pv-press grid min-h-[49px] grid-cols-[1.21fr_1fr_1fr_auto_auto] items-center gap-[5px] py-2 text-sm hover:bg-black/5 focus-visible:-outline-offset-2 @min-[620px]:grid-cols-[repeat(3,minmax(0,1fr))_108px_auto] @min-[620px]:gap-2.5",
          multiple ? "@min-[620px]:min-h-[82px]" : "@min-[620px]:min-h-[104px]",
        )}
        to="/t/$dealId"
        params={{ dealId: deal.id }}
        aria-label={`${ticketSummaryLabel(ticket)} ${ticketProvider(ticket.provider)}, ${price}`}
      >
        {(["section", "row", "seat"] as const).map((field) => (
          <span
            key={field}
            className="min-w-0 leading-tight [overflow-wrap:anywhere] @min-[620px]:grid @min-[620px]:gap-0.5 @min-[620px]:font-medium"
          >
            <span className="capitalize">
              {field === "section" ? (
                <>
                  Sec<span className="hidden @min-[620px]:inline">tion</span>
                </>
              ) : (
                field
              )}
            </span>{" "}
            <b className="text-base leading-tight @min-[620px]:text-[22px]">{ticket[field]}</b>
          </span>
        ))}
        <strong className="min-w-[54px] text-end text-[19px] leading-tight tracking-[-0.035em] @min-[620px]:text-[26px]">
          {price}
        </strong>
        <ChevronRight aria-hidden className="size-[18px] @min-[620px]:size-[21px]" />
      </Link>
    </li>
  );
}

export function BrowseCards({ items }: { items: DealSummaryT[] }) {
  return (
    <ul className="@container grid gap-3 md:gap-3.5">
      {groupSeats(items).map(({ first, seats }) => {
        const { ticket } = first;
        const palette = ticketPalette(ticket.eventName);
        return (
          <li
            key={first.id}
            className={cn(
              "grid overflow-clip rounded-[19px] shadow-[0_1px_2px_#0000000c,0_4px_11px_#0000000a] @min-[620px]:grid-cols-[42.45%_1fr]",
              stripColors[palette.variant],
            )}
          >
            <div
              className={cn(
                "relative grid content-center overflow-hidden py-2.5 ps-4 pe-[25%] @min-[620px]:py-[15px] @min-[620px]:ps-[22px] @min-[620px]:pe-[32%]",
                palette.background,
                palette.foreground,
              )}
            >
              <TicketPrint
                title={ticket.eventName}
                className={cn(
                  "absolute top-1/2 -right-[13px] size-[98px] max-w-[27%] -translate-y-1/2 @min-[620px]:-right-4 @min-[620px]:max-w-[35%]",
                  seats.length > 1 ? "@min-[620px]:size-[174px]" : "@min-[620px]:size-[139px]",
                )}
              />
              <div className="relative text-sm leading-[1.25] font-[550] [overflow-wrap:anywhere] @min-[620px]:text-[15px]">
                <h2 className="text-xl leading-[1.25] font-bold tracking-[-0.032em] @min-[620px]:text-[23px]">
                  {ticket.eventName}
                </h2>
                <p className="mt-0.5 font-semibold @min-[620px]:mt-[5px]">
                  <EventDate ticket={ticket} /> / {ticketProvider(ticket.provider)}
                </p>
                {ticket.venue ? <p className="mt-px @min-[620px]:mt-0.5">{ticket.venue}</p> : null}
              </div>
            </div>
            <ul className="grid content-stretch px-4 @min-[620px]:ps-[30px] @min-[620px]:pe-6">
              {seats.map((deal) => (
                <SeatRow key={deal.id} deal={deal} multiple={seats.length > 1} />
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

function BuyerNotes({ demo }: { demo: boolean }) {
  const notes = [
    {
      Icon: MailCheck,
      title: demo ? "Demo ticket" : "Verified receipts",
      text: demo
        ? "This sample ticket is for practice."
        : "We check each seller’s original ticket receipt.",
    },
    { Icon: ShieldCheck, title: "No buyer fees", text: "The price you see is the total you pay." },
    {
      Icon: LockKeyhole,
      title: "Payment on hold",
      text: "Check the seat in the ticket app before accepting.",
    },
  ];
  return (
    <aside className="hidden content-start gap-[23px] @min-[840px]:grid">
      <h2 className="text-[21px] font-bold tracking-[-0.032em]">How buying works</h2>
      {notes.map(({ Icon, title, text }) => (
        <div className="flex items-start gap-[13px]" key={title}>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-(--app-glass) text-(--app-lilac)">
            <Icon aria-hidden className="size-[22px]" />
          </span>
          <div>
            <h3 className="text-lg font-bold">{title}</h3>
            <p className="text-pv-muted mt-1 leading-snug">{text}</p>
          </div>
        </div>
      ))}
    </aside>
  );
}

export function SingleSeat({ deal }: { deal: DealSummaryT }) {
  const { ticket, money } = deal;
  const palette = ticketPalette(ticket.eventName);
  const price = formatDollars(money.priceCents);
  return (
    <div className="grid gap-[6%] @min-[840px]:grid-cols-[61.57%_1fr]">
      <article className="overflow-clip rounded-[21px] shadow-[0_1px_2px_#0000000c,0_4px_11px_#0000000a]">
        <div
          className={cn(
            "relative overflow-hidden p-[18px] md:px-[29px] md:py-[25px]",
            palette.background,
            palette.foreground,
          )}
        >
          <TicketPrint
            title={ticket.eventName}
            className="absolute top-1/2 -right-[22px] size-[141px] max-w-[39%] -translate-y-1/2 md:size-[211px] md:max-w-[34%]"
          />
          <div className="relative w-[69%] [overflow-wrap:anywhere]">
            <p className="mb-3.5 text-sm font-semibold md:mb-6 md:text-base">
              {ticketProvider(ticket.provider)}
            </p>
            <h2 className="text-2xl leading-tight font-bold tracking-[-0.032em] md:text-[31px]">
              {ticket.eventName}
            </h2>
            <p className="mt-[5px] text-[15px] leading-[1.4] font-[550] md:text-base">
              <time dateTime={ticket.eventDate}>{formatEventDate(ticket.eventDate)}</time>
              {ticket.venue ? (
                <>
                  <span className="hidden md:inline"> / </span>
                  <span className="block md:inline">{ticket.venue}</span>
                </>
              ) : null}
            </p>
          </div>
        </div>
        <div className="border-pv-line grid gap-[17px] rounded-b-[21px] border border-t-0 p-[18px] md:gap-[23px] md:px-[29px] md:py-[25px]">
          <dl className="divide-pv-line grid grid-cols-3 divide-x rounded-[13px] bg-(--app-soft) py-[13px] text-center md:bg-(--app-glass)">
            {(["section", "row", "seat"] as const).map((field) => (
              <div key={field} className="px-1.5">
                <dt className="text-pv-muted text-xs font-semibold tracking-[0.06em] uppercase">
                  {field}
                </dt>
                <dd className="mt-1 text-[25px] leading-none font-bold tracking-tight [overflow-wrap:anywhere]">
                  {ticket[field]}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[17px] font-bold tracking-tight md:text-xl">Total for 1 seat</p>
              <p className="text-pv-muted text-sm">No buyer fees</p>
            </div>
            <strong className="text-[28px] tracking-[-0.035em] md:text-[32px]">{price}</strong>
          </div>
          <Link
            className={buttonStyles()}
            to="/t/$dealId"
            params={{ dealId: deal.id }}
            aria-label={`View ticket, ${formatSeatLine(ticket)}, ${price}`}
          >
            View ticket <ArrowRight aria-hidden className="size-[19px]" />
          </Link>
        </div>
      </article>
      <BuyerNotes demo={ticket.provider === "demo"} />
    </div>
  );
}
