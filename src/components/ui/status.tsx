import { Check, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

/** Polite live region. Mount it once and change the text to announce a transition. */
export function LiveStatus({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <output aria-atomic aria-live="polite" className={cn("sr-only", className)}>
      {children}
    </output>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("pv-skeleton", className)} />;
}

interface InlineErrorProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

/** Required actions and failures stay visible in the affected area. */
export function InlineError({
  message,
  onRetry,
  retryLabel = "Try again",
  className,
}: InlineErrorProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 rounded-[18px] bg-pv-peach p-4 text-pv-ink sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
      role="alert"
    >
      <p className="text-pv-note flex items-start gap-2 font-semibold">
        <TriangleAlert aria-hidden className="text-pv-action mt-0.5 size-4 shrink-0" />
        {message}
      </p>
      {onRetry ? (
        <Button onClick={onRetry} variant="quiet">
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function SuccessNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-center gap-2 text-pv-note font-semibold text-pv-fern", className)}>
      <Check aria-hidden className="size-4" />
      {children}
    </p>
  );
}

export function Overline({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "font-pv-mono text-[11px] font-semibold uppercase leading-[1.2] tracking-[0.15em]",
        className,
      )}
    >
      {children}
    </p>
  );
}

export function PageTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h1
      className={cn(
        "text-balance text-[40px] font-extrabold leading-[1.05] tracking-[-0.055em] md:text-[64px]",
        className,
      )}
    >
      {children}
    </h1>
  );
}
