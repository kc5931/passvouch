import { CLAIRO_PHOTO, PHOTO_CREDIT, printSpec, ROSETTE, SPARKLE_PATH, SPARKLES } from "~/lib/art";
import type { PrintInk } from "~/lib/art";
import { formatPrintDate } from "~/lib/format";
import { cn } from "~/lib/utils";

export interface ArtTicket {
  eventName: string;
  eventDate: string;
  venue: string | null;
}

const INK_BACKGROUND: Record<PrintInk, string> = {
  green: "bg-pv-print-green",
  blue: "bg-pv-print-blue",
  red: "bg-pv-print-red",
  plum: "bg-pv-print-plum",
};

interface ArtProps {
  ticket: ArtTicket;
  /** Drops the printed microtype on thumbnails narrower than 120px. */
  micro?: boolean;
  className?: string;
}

/** Engraved rosette print, drawn the same way for the same event on every screen. No remote lookup. */
export function PressPrint({ ticket, micro = true, className }: ArtProps) {
  const spec = printSpec(ticket.eventName, ticket.eventDate, ticket.venue);
  return (
    <div
      aria-hidden
      className={cn(
        "pv-container relative size-full overflow-hidden text-pv-cream",
        INK_BACKGROUND[spec.ink],
        className,
      )}
    >
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 size-full"
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 0 400 200"
      >
        <g transform={`translate(321 109) rotate(${spec.rotation})`}>
          {ROSETTE.map((ellipse) => (
            <ellipse
              key={ellipse.rotate}
              cx={0}
              cy={0}
              fill="none"
              opacity={0.66}
              rx={ellipse.rx}
              ry={ellipse.ry}
              stroke="currentColor"
              strokeWidth={0.85}
              transform={`rotate(${ellipse.rotate})`}
            />
          ))}
        </g>
        {SPARKLES.map((sparkle) => (
          <path
            key={`${sparkle.x}-${sparkle.y}`}
            d={SPARKLE_PATH}
            fill="currentColor"
            transform={`translate(${sparkle.x} ${sparkle.y}) scale(${sparkle.scale})`}
          />
        ))}
      </svg>
      <div className="absolute inset-x-[7%] inset-y-0 flex flex-col justify-between py-[7%]">
        <span
          className={cn(
            "font-pv-mono text-[3cqw] font-semibold leading-[1.4] tracking-[0.15em]",
            !micro && "invisible",
          )}
        >
          PASSVOUCH
        </span>
        <span
          className={cn(
            "block origin-[30%_50%] -rotate-6 font-pv-serif font-[620] italic leading-none tracking-[-0.066em]",
            spec.titleSize === 14 ? "text-[14cqw]" : "text-[8cqw]",
            !micro && "text-[16cqw]",
          )}
        >
          {spec.title}
        </span>
        <span
          className={cn(
            "font-pv-mono text-[3cqw] font-semibold leading-[1.4] tracking-[0.15em]",
            !micro && "invisible",
          )}
        >
          {formatPrintDate(ticket.eventDate)}
        </span>
      </div>
    </div>
  );
}

/** The curated Clairo duotone. Only the sample ticket on the home page and in demo catalogs uses it. */
export function PhotoArt({
  tour = "Charm Tour",
  name = "Clairo",
  className,
}: {
  tour?: string;
  name?: string;
  className?: string;
}) {
  return (
    <div
      className={cn("pv-container relative size-full overflow-hidden bg-pv-print-red", className)}
    >
      <img
        alt=""
        className="absolute inset-0 size-full object-cover object-[50%_36%] @max-[260px]:object-[74%_center]"
        decoding="async"
        height={1120}
        src={CLAIRO_PHOTO}
        width={1680}
      />
      <div aria-hidden className="pv-photo-shade absolute inset-0" />
      <div
        aria-hidden
        className="text-pv-cream absolute start-[6%] top-1/2 -translate-y-1/2 -rotate-[7deg]"
      >
        <span className="font-pv-serif block text-[17cqw] leading-[0.99] font-semibold tracking-[-0.085em] italic">
          {name}
        </span>
        <span className="font-pv-mono mt-[2cqw] block text-[3cqw] leading-[1.6] font-semibold tracking-[0.22em] uppercase">
          {tour}
        </span>
      </div>
      <a
        className="focus-visible:bg-pv-paper focus-visible:text-pv-micro focus-visible:text-pv-ink sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:end-2 focus-visible:bottom-2 focus-visible:rounded focus-visible:px-2 focus-visible:py-1"
        href={PHOTO_CREDIT.href}
        rel="noreferrer"
        target="_blank"
      >
        Photo by {PHOTO_CREDIT.label}, {PHOTO_CREDIT.licenseLabel}
      </a>
    </div>
  );
}
