import { useEffect, useRef, useState } from "react";
import { Temporal } from "temporal-polyfill";

export interface Countdown {
  nowMs: number;
  remainingMs: number;
  /** Share of the interval still left, clamped to [0, 1]. */
  fraction: number;
  elapsed: boolean;
}

export function currentMs(): number {
  return Temporal.Now.instant().epochMilliseconds;
}

export function instantMs(iso: string): number {
  return Temporal.Instant.from(iso).epochMilliseconds;
}

/** Wall clock that re-reads the real time on every tick and when the tab becomes visible again. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(currentMs);
  useEffect(() => {
    const tick = () => setNow(currentMs());
    const timer = setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [intervalMs]);
  return now;
}

export function countdownAt(startMs: number, endMs: number, nowMs: number): Countdown | null {
  if (endMs <= startMs) return null;
  const remainingMs = Math.max(0, endMs - nowMs);
  return {
    nowMs,
    remainingMs,
    fraction: Math.min(1, remainingMs / (endMs - startMs)),
    elapsed: remainingMs === 0,
  };
}

/** Refresh each crossed boundary, even when the next interval has already replaced the old one. */
export function useDeadlineRefresh(deadline: string | null, nowMs: number, onElapsed: () => void) {
  const firedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!deadline || nowMs < instantMs(deadline) || firedFor.current === deadline) return;
    firedFor.current = deadline;
    onElapsed();
  }, [deadline, nowMs, onElapsed]);
}
