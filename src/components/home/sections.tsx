import { Link } from "@tanstack/react-router";
import { ArrowRight, CircleCheck, Lock, MailCheck, TicketCheck } from "lucide-react";
import type { ReactNode } from "react";

import { Arena, Page } from "~/components/layout/page";
import { ListingCard } from "~/components/ticket/cards";
import { Pass } from "~/components/ticket/pass";
import type { PassTicket } from "~/components/ticket/pass";
import { FaqAccordion } from "~/components/ui/accordion";
import { buttonStyles } from "~/components/ui/button";
import { InlineError, Overline, Skeleton } from "~/components/ui/status";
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

export function Hero() {
  return (
    <section className="@container">
      <div className="grid grid-cols-1 @min-[920px]:grid-cols-[51%_49%]">
        <div className="flex flex-col items-start justify-center gap-6 px-5 py-10 @min-[600px]:px-[7%] @min-[920px]:py-14 @min-[920px]:ps-[max(5vw,calc((100vw-1160px)/2))] @min-[920px]:pe-[3vw]">
          <h1 className="text-[clamp(36px,9.6vw,60px)] leading-[1.01] font-extrabold tracking-[-0.044em] @min-[920px]:text-[clamp(44px,4.2vw,62px)]">
            <span className="block">Swap concert tickets</span>
            <em className="font-pv-serif text-pv-action block leading-[1.04] font-[560] tracking-[-0.04em]">
              directly with fans
            </em>
          </h1>
          <p className="text-pv-muted text-pv-lead max-w-[41ch] @min-[1120px]:text-[21px]">
            Buy and sell Ticketmaster or AXS tickets directly with another fan while PassVouch holds
            the payment until you check your seat.
          </p>
          <div className="flex w-full flex-col gap-4">
            <div className="flex flex-col gap-3 min-[390px]:flex-row min-[390px]:flex-wrap">
              <Link
                className={buttonStyles("primary", "px-4 text-base max-sm:min-h-[49px]")}
                to="/create"
              >
                Sell a ticket <ArrowRight aria-hidden className="size-[18px]" />
              </Link>
              <Link
                className={buttonStyles("secondary", "px-4 text-base max-sm:min-h-[49px]")}
                to="/browse"
              >
                Browse open swaps
              </Link>
            </div>
            <p className="text-pv-note flex items-center gap-3 font-semibold">
              <span className="flex items-center gap-2">
                <CircleCheck aria-hidden className="text-pv-fern size-4" />
                No buyer fees
              </span>
              <span className="border-pv-edge border-s ps-3">1% seller fee</span>
            </p>
          </div>
        </div>
        <div className="relative isolate flex min-h-[478px] items-center justify-center bg-(--bo-red) py-10 @min-[920px]:min-h-[680px]">
          <Arena />
          <Pass
            kind="price"
            photo
            priceCents={32000}
            ticket={HERO_TICKET}
            className="w-[77%] max-w-[302px] rotate-[4deg] @min-[920px]:max-w-[405px] @min-[920px]:rotate-[5deg]"
          />
        </div>
      </div>
    </section>
  );
}

function SectionTitle({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <Overline className="text-pv-action">{label}</Overline>
      <h2 className="text-[35px] leading-[1.06] font-extrabold tracking-[-0.048em] md:text-[52px]">
        {children}
      </h2>
    </div>
  );
}

const STEPS = [
  {
    icon: MailCheck,
    title: "Start with a receipt",
    body: "The seller shares a link after we check the event and seat in the original receipt email.",
  },
  {
    icon: Lock,
    title: "Keep payment on hold",
    body: "The buyer pays the listed price. The seller sends the ticket in Ticketmaster or AXS.",
  },
  {
    icon: TicketCheck,
    title: "Check before accepting",
    body: "Match the event, section, row and seat in the ticket app. Confirm here to pay the seller.",
  },
];

export function HowItWorks() {
  return (
    <section className="border-pv-line border-y">
      <Page className="flex flex-col gap-9 py-12 md:py-[76px]">
        <SectionTitle label="From receipt to transfer">How a swap works</SectionTitle>
        <ol className="grid gap-8 md:grid-cols-3 md:gap-12">
          {STEPS.map(({ icon: Icon, title, body }, index) => (
            <li key={title} className="flex flex-col gap-2">
              <div className="text-pv-action border-pv-edge font-pv-mono mb-2 flex items-center justify-between border-b pb-4 font-semibold">
                <Icon aria-hidden className="size-7" />0{index + 1}
              </div>
              <h3 className="text-[23px] font-bold tracking-[-0.035em]">{title}</h3>
              <p className="text-pv-muted">{body}</p>
            </li>
          ))}
        </ol>
      </Page>
    </section>
  );
}

function Row({ label, cents, className }: { label: string; cents: number; className?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${className ?? ""}`}>
      <dt>{label}</dt>
      <dd className="pv-tnum font-bold">${(cents / 100).toFixed(2)}</dd>
    </div>
  );
}

export function PriceComparison() {
  const example = priceBreakdown(32000);
  return (
    <section className="bg-pv-recess border-pv-line border-b">
      <Page className="grid items-center gap-8 py-12 md:grid-cols-[0.9fr_1fr] md:gap-12 md:py-[76px]">
        <div className="flex flex-col gap-4">
          <Overline className="text-pv-action">The $320 example</Overline>
          <h2 className="font-pv-serif text-[clamp(35px,5vw,66px)] leading-[1.08] font-[560] tracking-[-0.05em] italic">
            Buyers pay zero,
            <br /> sellers pay 1%
          </h2>
        </div>
        <div className="rounded-pv-pass border-pv-line bg-pv-white border p-5 md:p-7">
          <dl className="text-pv-note md:text-pv-body flex flex-col gap-3">
            <Row label="StubHub estimate" cents={example.priceCents + example.comparisonFeeCents} />
            <Row label="PassVouch buyer total" cents={example.priceCents} />
            <Row
              label="Estimated buyer savings"
              className="text-pv-fern font-bold"
              cents={example.comparisonFeeCents}
            />
            <Row
              label="PassVouch seller fee (1%)"
              className="border-pv-line border-t pt-3"
              cents={example.feeCents}
            />
            <Row
              label="Combined fee savings"
              className="pv-dashed-rule pt-4 font-bold"
              cents={example.savingsCents}
            />
          </dl>
          <p className="text-pv-small text-pv-muted mt-4">
            This example adds 30% to the ticket price for comparison. Actual fees vary. We subtract
            the seller fee to calculate combined savings.
          </p>
        </div>
      </Page>
    </section>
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

  return (
    <section className="border-pv-line border-b">
      <Page className="flex flex-col gap-7 py-12 md:py-[76px]">
        <SectionTitle label="Listed by fans">Open Swaps</SectionTitle>
        {open.length ? (
          <>
            <ul className="border-pv-line border-t">
              {open.map((deal) => (
                <ListingCard key={deal.id} deal={deal} />
              ))}
            </ul>
            <Link className={buttonStyles("capsule", "self-start rounded-pv-control")} to="/browse">
              View all swaps <ArrowRight aria-hidden className="size-4" />
            </Link>
          </>
        ) : loading ? (
          <Skeleton className="h-28" />
        ) : failed ? (
          <InlineError message="We couldn't load open swaps right now." onRetry={onRetry} />
        ) : (
          <div className="flex flex-col items-start gap-4">
            <p className="text-pv-muted">
              No open swaps yet. List your ticket here so other fans can find it.
            </p>
            <Link className={buttonStyles()} to="/create">
              Sell a ticket <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        )}
      </Page>
    </section>
  );
}

const FAQ = [
  {
    question: "What does “receipt verified” mean?",
    answer:
      "We checked the event and seat in the original purchase email. The seller still needs to transfer the ticket to your account.",
  },
  {
    question: "What if my ticket never arrives?",
    answer:
      "Your payment is held until you confirm the ticket. If it does not arrive in time, you get a full refund.",
  },
  {
    question: "What if I get the wrong seat?",
    answer:
      "Leave the transfer unaccepted and report it. If you already accepted, upload the acceptance email from the provider so we can verify the mismatch and refund you.",
  },
  {
    question: "Who can see my listing?",
    answer:
      "Only people with your link, unless you choose to also list it in Open Swaps. You can cancel before anyone buys.",
  },
] as const;

export function TrustQuestions({ demo }: { demo: boolean }) {
  return (
    <section>
      <Page className="grid gap-8 pt-12 md:grid-cols-[0.9fr_1fr] md:gap-12 md:pt-[76px]">
        <SectionTitle label="Before you swap">Common questions</SectionTitle>
        <div className="flex flex-col gap-6">
          <FaqAccordion items={FAQ} />
          {demo ? (
            <Link
              className={buttonStyles("link", "self-start underline underline-offset-4")}
              to="/sign-in"
            >
              Try the live demo <ArrowRight aria-hidden className="size-4" />
            </Link>
          ) : null}
        </div>
      </Page>
    </section>
  );
}
