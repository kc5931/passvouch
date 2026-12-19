import { cn } from "~/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      className={cn("size-[26px]", className)}
      viewBox="0 0 44 38"
      fill="currentColor"
    >
      <g transform="rotate(-14 22 19)">
        <path
          fillRule="evenodd"
          d="M2 9q0-4 4-4h32q4 0 4 4v6a4 4 0 0 0 0 8v6q0 4-4 4H6q-4 0-4-4v-6a4 4 0 0 0 0-8ZM12 20a2.2 2.2 0 0 1 3-3l4.2 4.4 9.8-9.5a2.2 2.2 0 0 1 3 3.2L20.8 26a2.2 2.2 0 0 1-3.2 0Z"
        />
      </g>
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
        stroke="var(--bo-panel)"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="7"
      />
    </svg>
  );
}

export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <svg aria-hidden className={cn("size-5 shrink-0", className)} viewBox="0 0 24 24">
      <path
        d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3 1 3-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3-2.6-1.9 1-3-1-3 2.6-1.9 1-3 3.2.1L12 1.5Z"
        fill="currentColor"
      />
      <path
        d="m7.8 12.2 3 3.1 5.5-6.2"
        fill="none"
        stroke="var(--bo-plate)"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.2"
      />
    </svg>
  );
}
