import { useIsFetching } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Link2Off, RefreshCw } from "lucide-react";
import { useState } from "react";

import { Checkout } from "~/components/deal/checkout";
import { BuyingTerms } from "~/components/deal/offer-terms";
import { OfferTicket } from "~/components/deal/offer-ticket";
import type { DealActions } from "~/components/deal/use-deal-actions";
import { Button, buttonStyles } from "~/components/ui/button";
import { useHealth, useViewerId } from "~/lib/auth";
import { ticketProvider } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { keys } from "~/lib/queries";
import { BPS, COMPARISON_FEE_BPS } from "~/shared/deal-status";
import type { DealViewT } from "~/shared/schemas";

interface OpenPanelProps {
  deal: DealViewT;
  fund: DealActions["fund"];
  startInCheckout: boolean;
}

function OfferPrice({ deal }: { deal: DealViewT }) {
  const { money } = deal;
  const estimate = money.priceCents + money.comparisonFeeCents;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-[38px] leading-[1.1] font-bold tracking-[-0.05em] md:text-[49px]">
          {formatDollars(money.priceCents)}
        </strong>
        <p className="text-[15px] font-bold tracking-tight md:text-base">1 ticket, no buyer fees</p>
      </div>
      <p className="text-pv-muted mt-1.5 text-sm leading-[1.35] md:text-base">
        Assuming a {(COMPARISON_FEE_BPS * 100) / BPS}% fee, the estimated StubHub total is{" "}
        {formatDollars(estimate)}. You’d save about {formatDollars(money.comparisonFeeCents)}.
      </p>
    </div>
  );
}

export function OpenPanel({ deal, fund, startInCheckout }: OpenPanelProps) {
  const viewerId = useViewerId();
  const navigate = useNavigate();
  const [checkout, setCheckout] = useState(startInCheckout && viewerId !== null);
  const signedIn = viewerId !== null;
  const staging = useHealth().data?.emailPassword;
  const email =
    deal.ticket.provider === "demo"
      ? "an email for the demo"
      : `your ${ticketProvider(deal.ticket.provider)} email`;

  function buy() {
    if (!signedIn) {
      void navigate({ to: "/sign-in", search: { next: `/t/${deal.id}?checkout=1` } });
      return;
    }
    setCheckout(true);
  }

  if (checkout && signedIn)
    return <Checkout deal={deal} fund={fund} onBack={() => setCheckout(false)} />;
  return (
    <div className="relative isolate">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 hidden h-[70px] bg-(--wallet-backdrop) md:block"
      />
      <h1 className="sr-only">Review your ticket</h1>
      <div className="mx-auto grid max-w-[1108px] gap-[17px] px-[18px] pt-[9px] pb-7 md:grid-cols-[48%_1fr] md:gap-[8%] md:pt-[50px]">
        <OfferTicket deal={deal} />
        <div className="border-pv-line min-w-0 border-t pt-4 md:border-t-0 md:pt-[38px]">
          <OfferPrice deal={deal} />
          <div className="border-pv-line mt-[18px] grid gap-2 border-b pb-[17px] md:mt-6 md:gap-2.5 md:pb-6">
            <Button onClick={buy}>
              Continue to checkout <ArrowRight aria-hidden className="size-[19px]" />
            </Button>
            <p className="text-pv-muted text-center text-sm md:text-[15px]">
              {staging
                ? "Checkout uses a sample email and test funds."
                : `${signedIn ? "Enter" : "Sign in and enter"} ${email} before paying.`}
            </p>
          </div>
          <div className="mt-[17px] md:mt-6">
            <BuyingTerms deal={deal} />
          </div>
        </div>
      </div>
    </div>
  );
}

interface UnavailableProps {
  title?: string;
  body?: string;
  deal?: DealViewT;
  onRetry?: () => void;
}

function Reserved({ deal, onRetry }: { deal: DealViewT; onRetry: () => void }) {
  const fetching = useIsFetching({ queryKey: keys.deal(deal.id) });
  return (
    <div className="relative isolate">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 hidden h-[70px] bg-(--wallet-backdrop) md:block"
      />
      <div className="mx-auto grid max-w-[1108px] gap-[26px] px-[18px] pt-[9px] pb-7 md:grid-cols-[48%_1fr] md:gap-[8%] md:pt-[50px]">
        <OfferTicket deal={deal} reserved />
        <div className="md:pt-[38px]">
          <h1 className="text-[25px] leading-[1.14] font-bold tracking-[-0.034em] md:text-[34px]">
            Someone is checking out
          </h1>
          <p className="text-pv-muted mt-3 leading-[1.45] md:mt-[17px] md:text-lg">
            This seat is on hold for another buyer. Check again in a moment to see if it’s
            available.
          </p>
          <div className="mt-[21px] grid gap-2 md:mt-[27px]">
            <Button busy={fetching > 0} onClick={onRetry}>
              Check availability <RefreshCw aria-hidden className="size-[18px]" />
            </Button>
            <Link className={buttonStyles("link", "text-pv-action")} to="/browse">
              Browse other tickets <ArrowRight aria-hidden className="size-[18px]" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function UnavailablePanel({
  title = "Ticket unavailable",
  body = "We couldn’t find this listing. Check that you have the full link or browse other tickets.",
  deal,
  onRetry,
}: UnavailableProps) {
  if (deal?.status === "reserved" && onRetry) return <Reserved deal={deal} onRetry={onRetry} />;
  return (
    <div className="relative isolate">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 hidden h-[70px] bg-(--wallet-backdrop) md:block"
      />
      <div className="mx-auto grid max-w-[516px] gap-[19px] px-[18px] pt-[min(18vh,150px)] pb-7 text-center md:gap-[23px] md:pt-[216px]">
        <div className="mx-auto grid size-[66px] place-items-center rounded-[21px] bg-(--app-glass) text-(--app-lilac) md:size-[76px] md:rounded-3xl">
          <Link2Off aria-hidden className="size-[28px] md:size-8" />
        </div>
        <div>
          <h1 className="text-[29px] leading-[1.16] font-bold tracking-[-0.04em] md:text-[39px]">
            {title}
          </h1>
          <p className="text-pv-muted mt-[11px] leading-[1.45] text-pretty md:text-lg">{body}</p>
        </div>
        <Link className={buttonStyles("primary", "mt-1.5")} to="/browse">
          Browse tickets <ArrowRight aria-hidden className="size-[18px]" />
        </Link>
      </div>
    </div>
  );
}
