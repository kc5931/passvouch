import { Check } from "lucide-react";

import { formatClockTime, formatRemaining, spokenRemaining } from "~/lib/format";
import { instantMs, useCountdown } from "~/lib/use-countdown";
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
    return { label: "Send by", startIso: timeline.fundedAt, endIso: deadlines.transferBy };
  }
  if (deal.status === "transferred" && timeline.transferMarkedAt && deadlines.inspectBy) {
    if (nowMs >= instantMs(deadlines.inspectBy)) return waitingForRefund(deadlines.inspectBy);
    return { label: "Check by", startIso: timeline.transferMarkedAt, endIso: deadlines.inspectBy };
  }
  return null;
}

const RADIUS = 19.5;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * One radial clock. The arc and the text come from the same current instant, and the deadline is
 * always written out.
 */
export function TransferClock({
  interval,
  onElapsed,
}: {
  interval: ClockInterval;
  onElapsed: () => void;
}) {
  const countdown = useCountdown(interval.startIso, interval.endIso, onElapsed);
  if (!countdown) return null;
  const spoken = countdown.elapsed ? "Time is up" : spokenRemaining(countdown.remainingMs);
  return (
    <div className="bg-pv-white ring-pv-line flex items-center gap-4 rounded-[22px] p-4 ring-1">
      <svg aria-hidden className="size-11 shrink-0 -rotate-90" viewBox="0 0 44 44">
        <circle cx="22" cy="22" fill="none" r={RADIUS} stroke="var(--line)" strokeWidth="5" />
        <circle
          cx="22"
          cy="22"
          fill="none"
          r={RADIUS}
          stroke="var(--action)"
          strokeDasharray={`${CIRCUMFERENCE * countdown.fraction} ${CIRCUMFERENCE}`}
          strokeLinecap="round"
          strokeWidth="5"
        />
      </svg>
      <div
        aria-label={`${interval.label} ${formatClockTime(interval.endIso)}. ${spoken}`}
        aria-live="off"
        className="flex min-w-0 flex-col"
        role="timer"
      >
        <span className="pv-tnum text-[28px] leading-none font-extrabold tracking-[-0.045em]">
          {formatRemaining(countdown.remainingMs)}
          <span className="text-pv-note text-pv-muted ms-2 font-bold">left</span>
        </span>
        <span className="pv-tnum text-pv-note text-pv-muted mt-1">
          {interval.label} {formatClockTime(interval.endIso)}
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
                "flex items-center gap-1.5 text-pv-small font-bold",
                !done && !current && "text-pv-muted",
              )}
            >
              {done ? (
                <span className="bg-pv-fern text-pv-on-fern grid size-4 place-items-center rounded-full">
                  <Check aria-hidden className="size-3" />
                </span>
              ) : (
                <span
                  aria-hidden
                  className={cn(
                    "size-4 rounded-full border-2",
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
