import { cn } from "~/lib/utils";

/** The ticket-with-check mark in poppy red. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden className={cn("size-[26px]", className)} fill="none" viewBox="0 0 32 28">
      <path
        d="M4.2 5.6 27.8 2.4c.9-.1 1.7.5 1.8 1.4l.5 4a3 3 0 0 0 .1 5.9l.5 4.1c.1.9-.5 1.7-1.4 1.8L4.3 22.6c-.9.1-1.7-.5-1.8-1.4l-.5-4a3 3 0 0 0-.1-5.9L1.4 7.4c-.1-.9.5-1.7 1.4-1.8Z"
        fill="var(--poppy)"
      />
      <path
        d="m10 13.6 4.1 4.3 8-9.1"
        stroke="#fff"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="3"
      />
    </svg>
  );
}

/** Outlined ticket glyph used on empty states and sign-in. */
export function TicketGlyph({ className }: { className?: string }) {
  return (
    <svg aria-hidden className={cn("size-14", className)} fill="none" viewBox="0 0 64 64">
      <path
        d="m9 19 44.2-7.6a3.5 3.5 0 0 1 4 2.8l1 5.9a5.5 5.5 0 0 0 4.5 6.4l-.1.1.9 5.6a3.5 3.5 0 0 1-2.8 4L14 54.8a3.5 3.5 0 0 1-4-2.8l-.9-5.7a5.5 5.5 0 0 0-4.5-6.4l-.9-5.5a3.5 3.5 0 0 1 2.8-4.1L9 19Z"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="4"
      />
      <path
        d="m24 33 6.5 6.5 12-13"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="4"
      />
    </svg>
  );
}

export function Sparkle({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      className={cn("pointer-events-none size-8", className)}
      viewBox="-20 -20 40 40"
    >
      <path d="M0 -20Q1 -1 20 0Q1 1 0 20Q-1 1 -20 0Q-1 -1 0 -20" fill="currentColor" />
    </svg>
  );
}

/** Round stamp with a check, used on the completion screen. */
export function SealCheck({ className }: { className?: string }) {
  return (
    <svg aria-hidden className={cn("size-[88px] text-pv-fern", className)} viewBox="0 0 88 88">
      <path
        d="M44 3l9.3 6.4 11.2-1.5 5.1 10 10 5.1-1.5 11.2L84.5 44l-6.4 9.3 1.5 11.2-10 5.1-5.1 10-11.2-1.5L44 85l-9.3-6.4-11.2 1.5-5.1-10-10-5.1 1.5-11.2L3.5 44l6.4-9.3-1.5-11.2 10-5.1 5.1-10 11.2 1.5L44 3Z"
        fill="currentColor"
      />
      <path
        d="m29 45 11 11.5 20-23"
        fill="none"
        stroke="var(--on-fern)"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="7"
      />
    </svg>
  );
}

export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <svg aria-hidden className={cn("size-5 shrink-0 text-pv-fern", className)} viewBox="0 0 24 24">
      <path
        d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3 1 3-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3-2.6-1.9 1-3-1-3 2.6-1.9 1-3 3.2.1L12 1.5Z"
        fill="currentColor"
      />
      <path
        d="m7.8 12.2 3 3.1 5.5-6.2"
        fill="none"
        stroke="var(--on-fern)"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.2"
      />
    </svg>
  );
}
