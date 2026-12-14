import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";

import { formatDeadline, formatRemaining, spokenRemaining } from "~/lib/format";
import { keys } from "~/lib/queries";
import { instantMs, countdownAt, useDeadlineRefresh } from "~/lib/use-countdown";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

export interface ClockInterval {
  label: string;
  startIso: string;
  endIso: string;
}

/**
 * Which stretch of time the deal is in right now, from UTC instants. Returns `null` when no timer applies, so the clock is hidden rather than
 * invented.
 */
export function activeInterval(deal: DealViewT, nowMs: number): ClockInterval | null {
  const { deadlines, timeline } = deal;
  const waitingForRefund = (from: string | null): ClockInterval | null =>
    from && deadlines.refundableAt && instantMs(from) < instantMs(deadlines.refundableAt)
      ? { label: "Refund available at", startIso: from, endIso: deadlines.refundableAt }
      : null;

  if (deal.status === "claim_pending" && timeline.claimInitiatedAt && deadlines.claimWindowEndsAt)
    return {
      label: "Review ends",
      startIso: timeline.claimInitiatedAt,
      endIso: deadlines.claimWindowEndsAt,
    };
  if (deal.status === "funded" && timeline.fundedAt && deadlines.transferBy) {
    if (nowMs >= instantMs(deadlines.transferBy)) return waitingForRefund(deadlines.transferBy);
    return { label: "Transfer by", startIso: timeline.fundedAt, endIso: deadlines.transferBy };
  }
  if (deal.status === "transferred" && timeline.transferMarkedAt && deadlines.inspectBy) {
    if (nowMs >= instantMs(deadlines.inspectBy)) return waitingForRefund(deadlines.inspectBy);
    return { label: "Check by", startIso: timeline.transferMarkedAt, endIso: deadlines.inspectBy };
  }
  return null;
}

const RADIUS = 20;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * One radial clock. The arc and the text come from the same current instant, and the deadline is
 * always written out.
 */
export function TransferClock({ deal, nowMs }: { deal: DealViewT; nowMs: number }) {
  const queryClient = useQueryClient();
  const interval = activeInterval(deal, nowMs);
  const first =
    deal.status === "funded"
      ? deal.deadlines.transferBy
      : deal.status === "transferred"
        ? deal.deadlines.inspectBy
        : null;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: keys.deal(deal.id) });
  useDeadlineRefresh(first, nowMs, refresh);
  useDeadlineRefresh(
    interval?.endIso === first ? null : (interval?.endIso ?? null),
    nowMs,
    refresh,
  );
  if (!interval) return null;
  const countdown = countdownAt(instantMs(interval.startIso), instantMs(interval.endIso), nowMs);
  if (!countdown) return null;
  const spoken = countdown.elapsed ? "Time is up" : spokenRemaining(countdown.remainingMs);
  return (
    <div className="@container flex flex-wrap items-center gap-3">
      <svg aria-hidden className="size-[46px] shrink-0 -rotate-90" viewBox="0 0 46 46">
        <circle cx="23" cy="23" fill="none" r={RADIUS} stroke="var(--bo-rule)" strokeWidth="4" />
        <circle
          cx="23"
          cy="23"
          fill="none"
          r={RADIUS}
          stroke="var(--bo-cta)"
          strokeDasharray={`${CIRCUMFERENCE * countdown.fraction} ${CIRCUMFERENCE}`}
          strokeLinecap={countdown.elapsed ? "butt" : "round"}
          strokeWidth="4"
        />
      </svg>
      <div
        aria-label={`${interval.label} ${formatDeadline(interval.endIso, nowMs)}. ${spoken}`}
        aria-live="off"
        className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2"
        role="timer"
      >
        <span className="pv-tnum text-[28px] leading-[1.1] font-extrabold tracking-[-0.02em] @min-[365px]:text-[37px] @min-[430px]:text-[42px]">
          {formatRemaining(countdown.remainingMs)}{" "}
          <span className="text-pv-note text-pv-muted ms-2 font-bold">left</span>
        </span>
        <span className="text-pv-small text-pv-muted">
          {interval.label}{" "}
          <time className="text-pv-ink block font-bold" dateTime={interval.endIso}>
            {formatDeadline(interval.endIso, nowMs)}
          </time>
        </span>
      </div>
    </div>
  );
}

const STEPS = ["Payment held", "Transferring", "Complete"] as const;

/**
 * Payment held, Transferring, Complete. The active step carries `aria-current` and a ring on top of
 * the text.
 */
export function StepBar({ complete }: { complete: boolean }) {
  const active = complete ? STEPS.length : 1;
  return (
    <ol aria-label="Progress" className="grid grid-cols-3 gap-2">
      {STEPS.map((step, index) => {
        const done = index < active;
        const current = index === active;
        return (
          <li
            key={step}
            aria-current={current ? "step" : undefined}
            className="flex flex-col gap-2"
          >
            <span
              className={cn(
                "h-1.5 rounded-pv-round",
                done ? "bg-pv-fern" : current ? "bg-pv-action" : "bg-pv-line",
              )}
            />
            <span
              className={cn(
                "flex items-center justify-center gap-1 text-xs font-bold text-center",
                !done && !current && "text-pv-muted",
              )}
            >
              {done ? (
                <span className="bg-pv-fern text-pv-on-fern grid size-4 shrink-0 place-items-center rounded-full">
                  <Check aria-hidden className="size-3" />
                </span>
              ) : (
                <span
                  aria-hidden
                  className={cn(
                    "size-4 shrink-0 rounded-full border-2",
                    current ? "border-pv-action ring-2 ring-pv-action/25" : "border-pv-edge",
                  )}
                />
              )}
              {step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
