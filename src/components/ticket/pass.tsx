import { Calendar, MapPin } from "lucide-react";
import type { ReactNode } from "react";

import { PhotoArt, PressPrint } from "~/components/ticket/art";
import { VerifiedBadge } from "~/components/ui/icons";
import { formatEventDate, verifiedLabel } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

export type PassTicket = DealViewT["ticket"];

const LONG_SEAT_VALUE = 12;

/**
 * Section, Row and Seat as a description list. Long values switch to full-width rows and wrap
 * anywhere.
 */
export function SeatStrip({
  ticket,
  className,
}: {
  ticket: Pick<PassTicket, "section" | "row" | "seat">;
  className?: string;
}) {
  const items = [
    { label: "Section", value: ticket.section },
    { label: "Row", value: ticket.row },
    { label: "Seat", value: ticket.seat },
  ];
  const stacked = items.some((item) => item.value.length > LONG_SEAT_VALUE);
  return (
    <dl className={cn(stacked ? "flex flex-col gap-3" : "grid grid-cols-3", className)}>
      {items.map((item, index) => (
        <div
          key={item.label}
          className={cn(
            stacked
              ? "flex flex-col gap-1"
              : cn(
                  "flex min-w-0 flex-col gap-2 ps-4",
                  index === 0 ? "ps-0" : "border-s border-pv-line",
                ),
          )}
        >
          <dt className="font-pv-mono text-pv-muted text-[11px] leading-[1.2] font-medium tracking-[0.08em] uppercase">
            {item.label}
          </dt>
          <dd className="break-anywhere m-0 text-[21.6px] leading-none font-bold tracking-[-0.04em] [overflow-wrap:anywhere]">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

interface PassProps {
  ticket: PassTicket;
  /** `price` shows the amount, `entry` shows the quantity. */
  kind?: "price" | "entry";
  priceCents?: number;
  /** Curated sample only. Real swaps always use the printed rosette. */
  photo?: boolean;
  className?: string;
  /** Rendered inside the cover, for example a sample badge. */
  coverOverlay?: ReactNode;
}

/** The collectible notched ticket. It summarizes a swap and never acts as an admission code. */
export function Pass({
  ticket,
  kind = "entry",
  priceCents,
  photo,
  className,
  coverOverlay,
}: PassProps) {
  return (
    <div className={cn("pv-pass-wrap", className)}>
      <article aria-label={`${ticket.eventName} ticket`} className="pv-pass-paper">
        <div className="relative h-[242px] overflow-hidden @max-[419px]:h-[168px]">
          {photo ? <PhotoArt /> : <PressPrint ticket={ticket} />}
          {coverOverlay}
        </div>
        <div className="flex flex-col gap-4 px-(--inset) py-6 @max-[419px]:py-[18px]">
          <h2 className="text-[29px] leading-[1.1] font-extrabold tracking-[-0.032em] text-balance break-words @max-[419px]:text-[24px]">
            {ticket.eventName}
          </h2>
          <div className="text-pv-body text-pv-muted flex flex-col gap-2">
            <p className="flex items-start gap-[10px]">
              <Calendar aria-hidden className="mt-[3px] size-4 shrink-0" />
              <time dateTime={ticket.eventDate}>{formatEventDate(ticket.eventDate)}</time>
            </p>
            {ticket.venue ? (
              <p className="flex items-start gap-[10px]">
                <MapPin aria-hidden className="mt-[3px] size-4 shrink-0" />
                <span className="[overflow-wrap:anywhere]">{ticket.venue}</span>
              </p>
            ) : null}
          </div>
          <SeatStrip className="mt-2" ticket={ticket} />
        </div>
        <PassStub kind={kind} priceCents={priceCents} provider={ticket.provider} />
      </article>
    </div>
  );
}

function PassStub({
  kind,
  priceCents,
  provider,
}: {
  kind: "price" | "entry";
  priceCents?: number;
  provider: PassTicket["provider"];
}) {
  return (
    <div className="pv-perforation mx-[13px] flex min-h-(--stub) flex-wrap items-center justify-between gap-x-3 gap-y-1 px-[calc(var(--inset)-13px)] py-2">
      <span className="text-pv-note text-pv-fern inline-flex items-center gap-2 font-bold tracking-[-0.015em]">
        <VerifiedBadge />
        {verifiedLabel(provider)}
      </span>
      {kind === "price" && priceCents !== undefined ? (
        <span className="text-[24px] leading-none font-extrabold tracking-[-0.04em]">
          {formatDollars(priceCents)}
        </span>
      ) : (
        <span className="text-pv-note font-bold">1 ticket</span>
      )}
    </div>
  );
}

/** Compact notched card used in the Open Swaps grid. The whole card opens one deal. */
export function ListingFace({
  ticket,
  priceCents,
  photo,
  title,
  sampleBadge,
}: {
  ticket: PassTicket;
  priceCents: number;
  photo?: boolean;
  title: ReactNode;
  sampleBadge?: ReactNode;
}) {
  return (
    <div className="pv-pass-wrap">
      <article className="pv-pass-paper pv-pass-compact">
        <div className="relative h-[164px] overflow-hidden">
          {photo ? <PhotoArt /> : <PressPrint ticket={ticket} />}
          {sampleBadge}
        </div>
        <div className="flex flex-col gap-1 px-(--inset) pt-5 pb-4">
          <h3 className="text-[22px] leading-[1.15] font-extrabold tracking-[-0.032em] text-balance break-words">
            {title}
          </h3>
          <p className="text-pv-note text-pv-muted">
            <time dateTime={ticket.eventDate}>{formatEventDate(ticket.eventDate)}</time>
          </p>
          {ticket.venue ? (
            <p className="text-pv-note text-pv-muted [overflow-wrap:anywhere]">{ticket.venue}</p>
          ) : null}
          <p className="text-pv-note mt-2 leading-[1.35] font-bold [overflow-wrap:anywhere]">
            Section {ticket.section}, Row {ticket.row}, Seat {ticket.seat}
          </p>
        </div>
        <div className="pv-perforation mx-[13px] flex min-h-(--stub) flex-wrap items-center justify-between gap-x-3 gap-y-1 px-[calc(var(--inset)-13px)] py-2">
          <span className="text-pv-small text-pv-fern inline-flex items-center gap-2 font-bold">
            <VerifiedBadge className="size-[18px]" />
            {verifiedLabel(ticket.provider)}
          </span>
          <span className="text-[22px] leading-none font-extrabold tracking-[-0.04em]">
            {formatDollars(priceCents)}
          </span>
        </div>
      </article>
    </div>
  );
}
