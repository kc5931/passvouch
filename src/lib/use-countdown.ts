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

/**
 * Remaining time recomputed from UTC instants on each render. `onElapsed` fires once per `endIso`
 * so the owner can refetch. The clock never changes money state by itself.
 */
export function useCountdown(
  startIso: string | null,
  endIso: string | null,
  onElapsed?: () => void,
): Countdown | null {
  const nowMs = useNow();
  const firedFor = useRef<string | null>(null);
  const endMs = endIso === null ? null : instantMs(endIso);
  const startMs = startIso === null ? null : instantMs(startIso);
  const elapsed = endMs !== null && nowMs >= endMs;

  useEffect(() => {
    if (!elapsed || endIso === null || firedFor.current === endIso) return;
    firedFor.current = endIso;
    onElapsed?.();
  }, [elapsed, endIso, onElapsed]);

  if (endMs === null || startMs === null || endMs <= startMs) return null;
  const remainingMs = Math.max(0, endMs - nowMs);
  const fraction = Math.min(1, Math.max(0, (endMs - nowMs) / (endMs - startMs)));
  return { nowMs, remainingMs, fraction, elapsed };
}
