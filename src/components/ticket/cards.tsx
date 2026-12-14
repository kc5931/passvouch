import { Link } from "@tanstack/react-router";
import { ChevronRight, Ticket } from "lucide-react";

import { PressPrint } from "~/components/ticket/art";
import { roleLabel, statusTag } from "~/lib/deal-copy";
import { formatPrintDate, formatSeatLine, ticketProvider } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealSummaryT } from "~/shared/schemas";

function CalendarDate({ iso }: { iso: string }) {
  const [day, month, year] = formatPrintDate(iso).split(" ");
  return (
    <time
      dateTime={iso}
      className="font-pv-mono flex flex-col items-center gap-0.5 text-xs leading-tight font-semibold"
    >
      <span className="text-pv-action">{month}</span>
      <span className="font-pv-sans text-2xl leading-none font-extrabold tracking-[-0.04em] @min-[640px]:text-[30px]">
        {Number(day)}
      </span>
      <span className="text-pv-muted">{year}</span>
    </time>
  );
}

export function ListingCard({
  deal,
  featured = false,
  mine = false,
}: {
  deal: DealSummaryT;
  featured?: boolean;
  mine?: boolean;
}) {
  const { ticket, money } = deal;
  return (
    <li className="@container">
      <Link
        params={{ dealId: deal.id }}
        to="/t/$dealId"
        className={cn(
          "pv-focus group grid items-center gap-x-3 gap-y-2 py-5 border-pv-line grid-cols-[42px_66px_minmax(0,1fr)] hover:bg-pv-ink/[0.025] @min-[640px]:gap-x-5",
          featured
            ? "rounded-pv-pass border bg-pv-white p-3 @min-[640px]:p-[18px] @min-[640px]:grid-cols-[40%_58px_minmax(0,1fr)] @min-[640px]:grid-rows-[1fr_auto]"
            : "border-b @min-[640px]:grid-cols-[58px_134px_minmax(0,1fr)_auto_auto]",
        )}
      >
        <CalendarDate iso={ticket.eventDate} />
        <div
          className={cn(
            "h-[73px] overflow-hidden rounded-[10px]",
            featured
              ? "@min-[640px]:order-first @min-[640px]:row-span-2 @min-[640px]:min-h-[232px] @min-[640px]:h-full"
              : "@min-[640px]:h-[94px]",
          )}
        >
          <PressPrint ticket={ticket} />
        </div>
        <div className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
          <h3
            className={cn(
              "font-[750] leading-[1.18] tracking-[-0.035em] text-[17px] @min-[640px]:text-[22px]",
              featured && "@min-[740px]:text-[26px]",
            )}
          >
            {ticket.eventName}
          </h3>
          {ticket.venue ? (
            <p className="text-pv-muted text-pv-small @min-[640px]:text-pv-note">{ticket.venue}</p>
          ) : null}
          <p className="text-pv-small @min-[640px]:text-pv-note font-semibold @min-[640px]:mt-1">
            {formatSeatLine(ticket)}
          </p>
        </div>
        <div
          className={cn(
            "col-span-full flex flex-wrap gap-x-3 gap-y-1 items-center justify-end text-pv-small font-semibold",
            featured
              ? "border-t border-pv-line pt-3 @min-[640px]:col-start-2 @min-[640px]:col-end-4"
              : "@min-[640px]:col-auto @min-[640px]:flex-col-reverse @min-[640px]:items-end",
          )}
        >
          <span
            className={cn(
              "flex items-center gap-1.5 text-pv-muted me-auto",
              !featured && "@min-[640px]:me-0",
            )}
          >
            {mine ? (
              `${roleLabel(deal.status, deal.viewerRole)} / ${statusTag(deal.status, deal.viewerRole)}`
            ) : (
              <>
                <Ticket aria-hidden className="size-4" />
                {ticketProvider(ticket.provider)}
              </>
            )}
          </span>
          <strong
            className={cn(
              "text-xl leading-tight font-extrabold tracking-[-0.035em] @min-[640px]:text-[25px]",
              featured && "@min-[640px]:text-[32px]",
            )}
          >
            {formatDollars(money.priceCents)}
          </strong>
          <ChevronRight
            aria-hidden
            className={cn("size-4 text-pv-muted", !featured && "@min-[640px]:hidden")}
          />
        </div>
        {!featured ? (
          <ChevronRight aria-hidden className="text-pv-muted hidden size-5 @min-[640px]:block" />
        ) : null}
      </Link>
    </li>
  );
}
