import { CLAIRO_PHOTO, PHOTO_CREDIT, printSpec, rosette } from "~/lib/art";
import type { PrintInk } from "~/lib/art";
import { formatPrintDate } from "~/lib/format";
import { cn } from "~/lib/utils";

export interface ArtTicket {
  eventName: string;
  eventDate: string;
  venue: string | null;
}

const INKS = {
  blue: "bg-(--bo-blue)",
  fir: "bg-(--bo-fir)",
  rust: "bg-(--bo-rust)",
  violet: "bg-(--bo-violet)",
  rose: "bg-(--bo-rose)",
};

export function Guilloche({ ink, className }: { ink: PrintInk; className?: string }) {
  const angle = ink === "fir" ? -31 : ink === "rust" ? 44 : 0;
  const weight = { blue: 1.35, fir: 1.35, rust: 1.6, violet: 1.5, rose: 1 }[ink];
  return (
    <svg
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 size-full", className)}
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 400 220"
    >
      <g
        className="@max-[120px]:-translate-x-[32%]"
        fill="none"
        stroke={ink === "violet" ? "var(--bo-plate)" : "var(--bo-sun)"}
        strokeWidth={weight}
      >
        <g transform={`translate(328 110) rotate(${angle})`}>
          {rosette(ink).map(({ rx, ry, rotate }) => (
            <ellipse key={rotate} rx={rx} ry={ry} transform={`rotate(${rotate})`} />
          ))}
        </g>
      </g>
    </svg>
  );
}

export function PressPrint({ ticket }: { ticket: ArtTicket }) {
  const spec = printSpec(ticket.eventName, ticket.eventDate, ticket.venue);
  return (
    <div
      aria-hidden
      className={cn(
        "pv-container relative size-full overflow-hidden text-pv-cream",
        INKS[spec.ink],
      )}
    >
      <Guilloche ink={spec.ink} />
      <div className="absolute inset-x-[6%] inset-y-[12%] flex flex-col justify-between @max-[120px]:hidden">
        <span className="font-pv-mono text-[3cqw] font-semibold tracking-[0.15em] @max-[155px]:invisible">
          PASSVOUCH
        </span>
        <span
          className={cn(
            "font-pv-serif font-[620] italic leading-none tracking-[-0.055em]",
            spec.titleSize === 16 ? "text-[16cqw]" : "text-[8cqw]",
          )}
        >
          {spec.title}
        </span>
        <span className="font-pv-mono text-[3cqw] font-semibold tracking-[0.15em] @max-[155px]:invisible">
          {formatPrintDate(ticket.eventDate)}
        </span>
      </div>
    </div>
  );
}

/** The curated Clairo duotone for the illustrated home ticket. */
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
        className="absolute inset-0 size-full object-cover object-[50%_35%] @max-[260px]:object-[78%_center]"
        decoding="async"
        height={1120}
        src={CLAIRO_PHOTO}
        width={1680}
      />
      <div aria-hidden className="pv-photo-shade absolute inset-0" />
      <div
        aria-hidden
        className="text-pv-cream absolute start-[6%] top-1/2 -translate-y-1/2 -rotate-[7deg] @max-[155px]:hidden"
      >
        <span className="font-pv-serif block text-[17cqw] leading-[0.99] font-[580] tracking-[-0.065em] italic">
          {name}
        </span>
        <span className="font-pv-mono mt-[2cqw] block text-[2.8cqw] leading-[1.6] font-semibold tracking-[0.24em] uppercase">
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
