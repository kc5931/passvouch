import { Calendar, MapPin, Ticket } from "lucide-react";

import { PhotoArt, PressPrint } from "~/components/ticket/art";
import { VerifiedBadge } from "~/components/ui/icons";
import { formatEventDate, ticketProvider } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

export type PassTicket = DealViewT["ticket"];

function SeatStrip({ ticket }: { ticket: PassTicket }) {
  const items = [
    { label: "Section", value: ticket.section },
    { label: "Row", value: ticket.row },
    { label: "Seat", value: ticket.seat },
  ];
  const stacked = items.some(({ value }) => value.length > 7);
  return (
    <dl
      className={cn("grid text-center", stacked ? "gap-3" : "grid-cols-3 divide-x divide-pv-tear")}
    >
      {items.map(({ label, value }) => (
        <div key={label} className="flex min-w-0 flex-col gap-1 px-1">
          <dt className="font-pv-mono text-pv-fine text-xs font-semibold tracking-[0.07em] uppercase">
            {label}
          </dt>
          <dd className="text-[clamp(20px,6cqw,27px)] leading-tight font-extrabold tracking-[-0.035em] [overflow-wrap:anywhere]">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

interface PassProps {
  ticket: PassTicket;
  kind?: "price" | "entry";
  priceCents?: number;
  photo?: boolean;
  className?: string;
}

export function Pass({ ticket, kind = "entry", priceCents, photo, className }: PassProps) {
  return (
    <div className={cn("pv-pass-wrap", className)}>
      <article
        aria-label={`${ticket.eventName} ticket`}
        className="text-pv-print-ink overflow-hidden rounded-[5cqw] [overflow-wrap:anywhere]"
      >
        <div className="bg-pv-cream [mask-image:radial-gradient(circle_at_left_bottom,transparent_2.3cqw,black_calc(2.3cqw+0.6px)),radial-gradient(circle_at_right_bottom,transparent_2.3cqw,black_calc(2.3cqw+0.6px))] [mask-composite:intersect]">
          <div className="relative h-[53cqw] overflow-hidden">
            {photo ? <PhotoArt /> : <PressPrint ticket={ticket} />}
          </div>
          <div className="flex flex-col gap-[2.3cqw] px-[6.5%] py-[5%]">
            <div className="font-pv-mono text-pv-fine flex items-center justify-between text-xs font-semibold tracking-[0.08em] uppercase">
              <span className="flex items-center gap-2">
                <Ticket aria-hidden className="size-4" />
                {ticketProvider(ticket.provider)}
              </span>
              1 SEAT
            </div>
            <h2 className="text-[max(21px,7.1cqw)] leading-[1.12] font-extrabold tracking-[-0.035em] text-balance">
              {ticket.eventName}
            </h2>
            <div className="text-pv-fine flex flex-col gap-1 text-[max(13px,3.85cqw)] leading-[1.35]">
              <p className="flex items-start gap-2">
                <Calendar aria-hidden className="mt-0.5 size-4 shrink-0" />
                <time dateTime={ticket.eventDate}>{formatEventDate(ticket.eventDate)}</time>
              </p>
              {ticket.venue ? (
                <p className="flex items-start gap-2">
                  <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {ticket.venue}
                </p>
              ) : null}
            </div>
          </div>
        </div>
        <div className="bg-pv-cream [mask-image:radial-gradient(circle_at_left_top,transparent_2.3cqw,black_calc(2.3cqw+0.6px)),radial-gradient(circle_at_right_top,transparent_2.3cqw,black_calc(2.3cqw+0.6px))] [mask-composite:intersect] px-[6.5%]">
          <div className="pv-perforation py-[5cqw]">
            <SeatStrip ticket={ticket} />
          </div>
          <div className="border-pv-tear flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t py-[3.8cqw]">
            <span className="text-pv-stamp inline-flex items-center gap-1.5 text-[max(13px,3.8cqw)] font-bold">
              <VerifiedBadge />
              {ticket.provider === "demo" ? "Demo receipt checked" : "Receipt verified"}
            </span>
            {kind === "price" && priceCents !== undefined ? (
              <span className="text-[max(19px,6cqw)] leading-none font-extrabold tracking-[-0.04em]">
                {formatDollars(priceCents)}
              </span>
            ) : null}
          </div>
        </div>
      </article>
    </div>
  );
}

export function TicketStub({ ticket }: { ticket: PassTicket }) {
  return (
    <div className="bg-pv-cream text-pv-print-ink rounded-pv-pass border-pv-tear @container flex flex-col gap-4 border p-4 [overflow-wrap:anywhere]">
      <div className="flex items-center gap-3">
        <div className="h-[74px] w-[70px] shrink-0 overflow-hidden rounded-lg">
          <PressPrint ticket={ticket} />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-pv-fine text-xs font-semibold">
            {ticketProvider(ticket.provider)}
          </span>
          <strong className="leading-tight">{ticket.eventName}</strong>
          <time className="text-pv-small text-pv-fine" dateTime={ticket.eventDate}>
            {formatEventDate(ticket.eventDate)}
          </time>
          {ticket.venue ? <p className="text-pv-small text-pv-fine">{ticket.venue}</p> : null}
        </div>
      </div>
      <div className="pv-perforation pt-4">
        <SeatStrip ticket={ticket} />
      </div>
    </div>
  );
}
