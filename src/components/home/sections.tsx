import { Link } from "@tanstack/react-router";
import { ArrowRight, CirclePlay, Link2, ShieldCheck, TicketCheck } from "lucide-react";
import type { ReactNode } from "react";

import { ListingCard } from "~/components/ticket/cards";
import { ListingFace, Pass } from "~/components/ticket/pass";
import type { PassTicket } from "~/components/ticket/pass";
import { FaqAccordion } from "~/components/ui/accordion";
import { buttonStyles } from "~/components/ui/button";
import { Sparkle } from "~/components/ui/icons";
import { InlineError, Skeleton } from "~/components/ui/status";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import { priceBreakdown } from "~/shared/deal-status";
import type { DealSummaryT } from "~/shared/schemas";

const HERO_TICKET: PassTicket = {
  provider: "ticketmaster",
  eventName: "Clairo: Charm Tour",
  eventDate: "2027-06-19",
  venue: "Madison Square Garden, New York",
  section: "112",
  row: "14",
  seat: "7",
};

export function Hero({ demo }: { demo: boolean }) {
  return (
    <section className="pv-container mx-auto w-full max-w-[1152px] px-5 md:px-6">
      <div className="flex flex-col items-center gap-10 py-10 text-center @[860px]:grid @[860px]:grid-cols-[minmax(0,1fr)_minmax(0,440px)] @[860px]:items-center @[860px]:gap-12 @[860px]:py-16 @[860px]:text-start">
        <div className="flex flex-col items-center gap-6 @[860px]:items-start">
          <h1 className="text-[48px] leading-[0.98] font-extrabold tracking-[-0.06em] text-balance @[860px]:text-[76px]">
            Real tickets.
            <br />
            <span className="relative inline-block">
              Safe swaps.
              <svg
                aria-hidden
                className="text-pv-action pointer-events-none absolute start-0 -bottom-3 h-3 w-full"
                preserveAspectRatio="none"
                viewBox="0 0 300 12"
              >
                <path
                  d="M2 8 C60 2 180 2 298 6"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="5"
                />
              </svg>
            </span>
          </h1>
          <p className="text-pv-lead text-pv-muted mt-2 max-w-[34ch]">
            Swap Ticketmaster and AXS tickets directly with other fans. Your payment stays
            protected.
          </p>
          <div className="flex w-full flex-col gap-3 @[480px]:w-auto @[480px]:flex-row">
            <Link className={buttonStyles("primary", "gap-3")} to="/create">
              Sell a ticket
              <ArrowRight aria-hidden className="size-[18px]" />
            </Link>
            <Link className={buttonStyles("secondary")} to="/browse">
              Browse open swaps
            </Link>
          </div>
          {demo ? (
            <Link className={buttonStyles("quiet", "gap-2 no-underline")} to="/sign-in">
              <CirclePlay aria-hidden className="size-4" />
              Try live demo
            </Link>
          ) : null}
        </div>
        <div className="relative mx-auto w-full max-w-[322px] @[860px]:max-w-[440px]">
          <Sparkle className="text-pv-action pointer-events-none absolute -start-6 top-2 z-10 size-9" />
          <Sparkle className="text-pv-ink pointer-events-none absolute -end-5 bottom-3 z-10 size-11" />
          <Sparkle className="text-pv-action pointer-events-none absolute -end-1 bottom-[-6px] z-10 size-4" />
          <div className="rotate-2 @[860px]:rotate-[5deg]">
            <Pass kind="price" photo priceCents={32000} ticket={HERO_TICKET} />
          </div>
        </div>
      </div>
    </section>
  );
}

export function Section({
  title,
  action,
  children,
  className,
  id,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section className="mx-auto w-full max-w-[1152px] px-5 md:px-6" aria-labelledby={id}>
      <div className={cn("flex flex-col gap-8 border-t border-pv-line py-12 md:py-16", className)}>
        <div className={cn("flex justify-between gap-4", action ? "items-end" : "items-start")}>
          <h2
            className="text-[36px] leading-[1.05] font-extrabold tracking-[-0.055em] md:text-[44px]"
            id={id}
          >
            {title}
          </h2>
          {action}
        </div>
        {children}
      </div>
    </section>
  );
}

const STEPS = [
  {
    icon: TicketCheck,
    tint: "bg-pv-peach text-pv-action",
    title: "Verify one seat",
    body: "The seller uploads the original receipt, picks a seat and sets a price.",
  },
  {
    icon: Link2,
    tint: "bg-pv-cream text-pv-print-ink",
    title: "Share the link",
    body: "Send it to another fan or list it here. The buyer pays the listed price.",
  },
  {
    icon: ShieldCheck,
    tint: "bg-pv-mint text-pv-fern",
    title: "Transfer the ticket",
    body: "Transfer it in Ticketmaster or AXS. We hold payment until receipt is confirmed.",
  },
] as const;

export function HowItWorks() {
  return (
    <Section id="how" title="How a swap works">
      <ol className="grid gap-8 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <li key={step.title} className="flex gap-4">
            <span
              className={cn(
                "grid size-[54px] shrink-0 place-items-center rounded-[16px]",
                step.tint,
              )}
            >
              <step.icon aria-hidden className="size-6" />
            </span>
            <div className="flex flex-col gap-1">
              <span className="font-pv-mono text-pv-action text-[11px] font-semibold tracking-[0.15em]">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="text-[21px] font-bold tracking-[-0.03em]">{step.title}</h3>
              <p className="text-pv-note text-pv-muted">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

export function PriceComparison() {
  const example = priceBreakdown(32000);
  const resale = example.priceCents + example.comparisonFeeCents;
  return (
    <section aria-labelledby="price" className="mx-auto w-full max-w-[1152px] px-5 md:px-6">
      <div className="border-pv-line grid items-center gap-8 border-t py-12 md:grid-cols-2 md:gap-12 md:py-16">
        <div className="flex flex-col gap-4">
          <h2
            className="text-[36px] leading-[1.05] font-extrabold tracking-[-0.055em] md:text-[44px]"
            id="price"
          >
            You pay the price on the <em className="font-pv-serif font-normal">ticket.</em>
          </h2>
          <p className="text-pv-lead text-pv-muted max-w-[40ch]">
            No buyer fee. Sellers pay 1% only when a swap completes. On a{" "}
            {formatDollars(example.priceCents)} ticket, that's {formatDollars(example.feeCents)}.
          </p>
        </div>
        <dl className="border-pv-line bg-pv-white text-pv-note flex flex-col gap-4 rounded-[28px] border p-6">
          <Row label="StubHub or SeatGeek (est.)" value={formatDollars(resale)} />
          <Row label="PassVouch buyer fee" value="$0" />
          <div className="border-pv-line border-t pt-4">
            <Row strong label="You pay on PassVouch" value={formatDollars(example.priceCents)} />
          </div>
          <Row
            accent
            label="Estimated difference"
            value={`~${formatDollars(example.comparisonFeeCents)}`}
          />
          <p className="text-pv-small text-pv-muted">
            Example with an estimated 30% resale markup. Actual prices and fees vary.
          </p>
        </dl>
      </div>
    </section>
  );
}

function Row({
  label,
  value,
  strong,
  accent,
}: {
  label: string;
  value: string;
  strong?: boolean;
  accent?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4",
        accent && "text-pv-fern",
        strong && "text-pv-body font-bold text-pv-ink",
      )}
    >
      <dt className={cn(!strong && !accent && "text-pv-muted")}>{label}</dt>
      <dd
        className={cn(
          "m-0 pv-tnum",
          strong ? "text-[22px] font-extrabold tracking-[-0.04em]" : "font-bold text-pv-ink",
          accent && "text-pv-fern",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

const SAMPLES: readonly { ticket: PassTicket; priceCents: number; photo?: boolean }[] = [
  { ticket: HERO_TICKET, priceCents: 32000, photo: true },
  {
    ticket: {
      provider: "axs",
      eventName: "Lorde: Ultrasound",
      eventDate: "2027-07-09",
      venue: "The Kia Forum, Inglewood",
      section: "101",
      row: "8",
      seat: "4",
    },
    priceCents: 18500,
  },
  {
    ticket: {
      provider: "ticketmaster",
      eventName: "Mitski",
      eventDate: "2027-08-03",
      venue: "Radio City Music Hall, NY",
      section: "2",
      row: "B",
      seat: "16",
    },
    priceCents: 14000,
  },
];

/**
 * Labelled examples shown only when no real listing is public. They never link and never mix with
 * live data.
 */
function SampleListings() {
  return (
    <ul aria-label="Sample listings" className="grid gap-5 md:grid-cols-3">
      {SAMPLES.map((sample) => (
        <li key={sample.ticket.eventName}>
          <ListingFace
            photo={sample.photo}
            priceCents={sample.priceCents}
            sampleBadge={
              <span className="rounded-pv-round bg-pv-ink text-pv-small text-pv-paper absolute end-3 top-3 px-3 py-1 font-bold">
                Sample
              </span>
            }
            ticket={sample.ticket}
            title={sample.ticket.eventName}
          />
        </li>
      ))}
    </ul>
  );
}

interface PreviewProps {
  items: readonly DealSummaryT[] | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
}

export function OpenSwapsPreview({ items, loading, failed, onRetry }: PreviewProps) {
  const open = (items ?? []).filter((deal) => deal.isPublic && deal.status === "open").slice(0, 3);
  let body: ReactNode;
  if (open.length > 0)
    body = (
      <ul className="grid gap-5 md:grid-cols-3">
        {open.map((deal) => (
          <li key={deal.id}>
            <ListingCard deal={deal} />
          </li>
        ))}
      </ul>
    );
  else if (loading)
    body = (
      <div aria-busy className="grid gap-5 md:grid-cols-3">
        <Skeleton className="h-[372px] rounded-[24px]" />
        <Skeleton className="hidden h-[372px] rounded-[24px] md:block" />
        <Skeleton className="hidden h-[372px] rounded-[24px] md:block" />
      </div>
    );
  else if (failed)
    body = <InlineError message="We couldn't load open swaps right now." onRetry={onRetry} />;
  else
    body = (
      <div className="flex flex-col gap-6">
        <div className="bg-pv-peach flex flex-col items-start gap-3 rounded-[24px] p-6">
          <h3 className="text-[22px] font-extrabold tracking-[-0.04em]">No open swaps yet</h3>
          <p className="text-pv-note text-pv-muted">
            Be the first. List a ticket and anyone browsing can find it.
          </p>
          <Link className={buttonStyles("primary")} to="/create">
            Sell a ticket
          </Link>
        </div>
        <SampleListings />
      </div>
    );
  return (
    <Section
      action={
        <Link className={buttonStyles("link", "gap-2 font-bold")} to="/browse">
          View all
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      }
      id="open-swaps"
      title="Open Swaps"
    >
      {body}
    </Section>
  );
}

const FAQ = [
  {
    question: "How do you check the ticket?",
    answer:
      "The seller uploads the original receipt email from Ticketmaster or AXS. We confirm it is genuine and unchanged, then list exactly one seat.",
  },
  {
    question: "What if my ticket never arrives?",
    answer:
      "Your payment is held until you confirm the ticket. If it does not arrive in time, you get a full refund.",
  },
  {
    question: "What if I get the wrong seat?",
    answer:
      "Leave the transfer unaccepted and report it. If you already accepted, upload the email from the provider and you get a full refund.",
  },
  {
    question: "Who can see my listing?",
    answer:
      "Only people with your link, unless you choose to also list it in Open Swaps. You can cancel before anyone buys.",
  },
] as const;

export function TrustQuestions() {
  return (
    <Section className="md:grid md:grid-cols-2 md:gap-12" id="faq" title="Before you swap">
      <FaqAccordion items={FAQ} />
    </Section>
  );
}
