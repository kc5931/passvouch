import { useQueryClient } from "@tanstack/react-query";
import { Check, Clock } from "lucide-react";

import { formatDeadline, formatRemaining, pluralize, spokenRemaining } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { keys } from "~/lib/queries";
import { instantMs, useDeadlineRefresh, useNow } from "~/lib/use-countdown";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

type Deal = DealViewT;

/** All durations come from this swap, including custom transfer times and short demos. */
export function duration(start: string | null, end: string | null, adjective = false) {
  if (!start || !end) return null;
  const seconds = (instantMs(end) - instantMs(start)) / 1000;
  if (seconds <= 0) return null;
  const unit = seconds % 3600 === 0 ? "hour" : seconds % 60 === 0 ? "minute" : "second";
  const count = seconds / (unit === "hour" ? 3600 : unit === "minute" ? 60 : 1);
  return adjective ? `${count}-${unit}` : pluralize(count, unit);
}

export function useTransferTime(deal: Deal) {
  const nowMs = useNow();
  const queryClient = useQueryClient();
  const { deadlines, status } = deal;
  const cutoff =
    status === "funded"
      ? deadlines.transferBy
      : status === "transferred"
        ? deadlines.inspectBy
        : null;
  const review = status === "claim_pending" ? deadlines.claimWindowEndsAt : null;
  const refund = cutoff ? deadlines.refundableAt : null;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: keys.deal(deal.id) });
  useDeadlineRefresh(cutoff, nowMs, refresh);
  useDeadlineRefresh(refund, nowMs, refresh);
  useDeadlineRefresh(review, nowMs, refresh);
  const expired = cutoff !== null && nowMs >= instantMs(cutoff);
  const reviewEnded =
    status === "claim_finalizable" || (review !== null && nowMs >= instantMs(review));
  const reviewLength = duration(deal.timeline.claimInitiatedAt, deadlines.claimWindowEndsAt, true);
  const wait = duration(deadlines.inspectBy ?? deadlines.transferBy, deadlines.refundableAt, true);
  const end = review ?? (expired ? refund : cutoff);
  return { nowMs, expired, reviewEnded, wait, reviewLength, end };
}

export type TransferTime = ReturnType<typeof useTransferTime>;

function clockLabel(deal: Deal, time: TransferTime) {
  const seller = deal.viewerRole === "seller";
  if (deal.status === "claim_pending") return "Review ends at";
  if (time.expired) return seller ? "Buyer can request a refund at" : "Refund available at";
  if (deal.status === "transferred") return seller ? "Buyer checks by" : "Check by";
  if (!seller) return "Transfer by";
  return deal.transferTo && deal.buyerDetailsMatch ? "Send by" : "Window ends at";
}

export function TransferClock({ deal, time }: { deal: Deal; time: TransferTime }) {
  const { end, nowMs, reviewEnded, wait } = time;
  const reviewEnd = deal.deadlines.claimWindowEndsAt;
  if (reviewEnded && reviewEnd)
    return (
      <p className="text-pv-fern flex items-center gap-2 text-[15px] font-[630]">
        <Check aria-hidden className="size-[18px] shrink-0" />
        Review ended at {formatDeadline(reviewEnd, nowMs)}
      </p>
    );
  const icon = <Clock aria-hidden className="size-[18px] shrink-0" strokeWidth={1.8} />;
  if (deal.status === "refundable")
    return (
      <p className="flex items-center gap-2 text-[15px] font-[630]">
        {icon}The {wait ? `${wait} ` : ""}wait is over
      </p>
    );
  if (!end) return null;
  const label = clockLabel(deal, time);
  const remaining = instantMs(end) - nowMs;
  const deadline = formatDeadline(end, nowMs);
  return (
    <div
      role="timer"
      aria-live="off"
      aria-label={`${label} ${deadline}. ${spokenRemaining(remaining)}`}
      className="flex items-center gap-2 text-[15px] leading-[1.38] font-[630]"
    >
      {icon}
      <span className="min-w-0 flex-1">
        {label} <time dateTime={end}>{deadline.replaceAll(" ", "\u00a0")}</time>
      </span>
      <span className="shrink-0 tabular-nums">{formatRemaining(remaining)} left</span>
    </div>
  );
}

export function Seats({ ticket }: { ticket: Deal["ticket"] }) {
  const cells = [
    ["Section", ticket.section],
    ["Row", ticket.row],
    ["Seat", ticket.seat],
  ] as const;
  return (
    <dl className="bg-pv-recess md:bg-pv-peach @container grid grid-cols-3 divide-x divide-current/20 rounded-2xl py-4 text-center">
      {cells.map(([label, value]) => (
        <div className="min-w-0 px-1" key={label}>
          <dt className="text-pv-muted text-xs leading-[1.4] font-semibold tracking-[0.09em] uppercase">
            {label}
          </dt>
          <dd
            className={cn(
              value.length > 4 ? "text-lg" : "text-[clamp(26px,7.5cqw,34px)]",
              "mt-[3px] leading-[1.06] font-[660] tracking-normal",
            )}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function PriceLine({
  label,
  cents,
  total,
  separated,
}: {
  label: string;
  cents: number;
  total?: boolean;
  separated?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-2 leading-[1.25]",
        separated && "border-pv-line border-t pt-[11px]",
      )}
    >
      <dt
        className={
          total ? "text-[17px] font-[630] tracking-[-0.018em]" : "text-pv-muted font-[460]"
        }
      >
        {label}
      </dt>
      <dd
        className={cn(
          "shrink-0",
          total ? "text-2xl leading-[1.25] font-bold tracking-[-0.032em]" : "font-[630]",
        )}
      >
        {formatDollars(cents)}
      </dd>
    </div>
  );
}

export function Breakdown({
  money,
  recipient,
  payment,
}: {
  money: Deal["money"];
  recipient: string;
  payment?: boolean;
}) {
  return (
    <dl className="flex flex-col gap-[11px]">
      <PriceLine label={payment ? "Payment on hold" : "Ticket price"} cents={money.priceCents} />
      <PriceLine label="Seller fee (1%)" cents={money.feeCents} />
      <PriceLine label={recipient} cents={money.sellerPayoutCents} total separated />
    </dl>
  );
}
