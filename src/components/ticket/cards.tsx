import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";

import { PressPrint } from "~/components/ticket/art";
import { ListingFace } from "~/components/ticket/pass";
import { roleLine, statusTag } from "~/lib/deal-copy";
import type { TagTone } from "~/lib/deal-copy";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealSummaryT } from "~/shared/schemas";

/** Entire card opens its deal through one stretched link. The focus ring sits outside the mask. */
export function ListingCard({ deal }: { deal: DealSummaryT }) {
  return (
    <div className="rounded-pv-pass ease-pv-out has-[a:focus-visible]:outline-pv-action relative transition-transform duration-150 hover:-translate-y-0.5 has-[a:focus-visible]:outline-[3px] has-[a:focus-visible]:outline-offset-4 motion-reduce:transition-none">
      <ListingFace
        priceCents={deal.money.priceCents}
        ticket={deal.ticket}
        title={
          <Link
            className="outline-none after:absolute after:inset-0 after:z-10 after:content-['']"
            params={{ dealId: deal.id }}
            to="/t/$dealId"
          >
            {deal.ticket.eventName}
          </Link>
        }
      />
    </div>
  );
}

const TONE: Record<TagTone, string> = {
  action: "bg-pv-peach text-pv-action",
  fern: "bg-pv-mint text-pv-fern",
  muted: "bg-transparent text-pv-muted",
  peach: "bg-pv-peach text-pv-ink",
  gold: "bg-pv-cream text-pv-print-ink",
};

export function StatusTag({
  label,
  tone,
  className,
}: {
  label: string;
  tone: TagTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-h-7 items-center rounded-pv-round px-3 text-pv-small font-bold leading-none tracking-[-0.01em]",
        TONE[tone],
        className,
      )}
    >
      {label}
    </span>
  );
}

/** One row in My Swaps. A summary never carries emails or detailed deadlines. */
export function SwapRow({ deal }: { deal: DealSummaryT }) {
  const tag = statusTag(deal.status, deal.viewerRole);
  return (
    <li className="border-pv-line relative border-b">
      <div className="flex items-center gap-4 py-5">
        <div className="h-[53px] w-[70px] shrink-0 overflow-hidden rounded-[10px] md:h-[72px] md:w-36 md:rounded-[12px]">
          <PressPrint micro={false} ticket={deal.ticket} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Link
            className="pv-focus text-pv-body leading-[1.2] font-bold tracking-[-0.025em] [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] md:text-[22px]"
            params={{ dealId: deal.id }}
            to="/t/$dealId"
          >
            {deal.ticket.eventName}
          </Link>
          <p className="text-pv-note text-pv-muted">
            {roleLine(deal.status, deal.viewerRole, deal.ticket.seat)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <StatusTag label={tag.label} tone={tag.tone} />
          <span className="text-pv-body leading-none font-bold tracking-[-0.03em] md:text-[20px]">
            {formatDollars(deal.money.priceCents)}
          </span>
        </div>
        <ChevronRight aria-hidden className="text-pv-muted hidden size-5 shrink-0 sm:block" />
      </div>
    </li>
  );
}
