import { useNavigate } from "@tanstack/react-router";
import { Lock, ShieldCheck, User } from "lucide-react";
import { useState } from "react";

import { Checkout } from "~/components/deal/checkout";
import type { DealActions } from "~/components/deal/use-deal-actions";
import { Button } from "~/components/ui/button";
import { useViewerId } from "~/lib/auth";
import { formatTransferWindow, pluralize, ticketProvider } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import type { DealViewT } from "~/shared/schemas";

interface OpenPanelProps {
  deal: DealViewT;
  fund: DealActions["fund"];
  /** Opens checkout right away, used after returning from sign-in. */
  startInCheckout: boolean;
}

/** The buying column: who sells, what it costs, what protects the buyer, and one action. */
export function OpenPanel({ deal, fund, startInCheckout }: OpenPanelProps) {
  const viewerId = useViewerId();
  const navigate = useNavigate();
  const [checkout, setCheckout] = useState(startInCheckout && viewerId !== null);
  const price = formatDollars(deal.money.priceCents);

  function buy() {
    if (viewerId === null) {
      void navigate({ to: "/sign-in", search: { next: `/t/${deal.id}?checkout=1` } });
      return;
    }
    setCheckout(true);
  }

  if (checkout && viewerId !== null)
    return <Checkout deal={deal} fund={fund} onBack={() => setCheckout(false)} />;
  return (
    <div className="flex flex-col gap-5 @min-[920px]/flow:gap-6">
      <div className="sr-only flex-col gap-3 @min-[920px]/flow:not-sr-only @min-[920px]/flow:flex">
        <p className="font-pv-mono text-pv-action text-xs font-semibold tracking-[0.12em] uppercase">
          One seat / {ticketProvider(deal.ticket.provider)}
        </p>
        <h1 className="text-[42px] leading-[1.06] font-extrabold tracking-[-0.035em]">
          Review your ticket
        </h1>
      </div>
      <SellerLine completed={deal.sellerCompletedSwaps} name={deal.sellerFirstName} />
      <div className="border-pv-line flex flex-col gap-2 @min-[920px]/flow:border-t @min-[920px]/flow:pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-[46px] leading-none font-extrabold tracking-[-0.05em] @min-[920px]/flow:text-[58px]">
            {price}
          </p>
          <p className="text-pv-note font-bold">All in, $0 buyer fee</p>
        </div>
        <div className="text-pv-muted flex flex-wrap justify-between gap-x-3 font-semibold">
          <span>
            Est. {formatDollars(deal.money.priceCents + deal.money.comparisonFeeCents)} on StubHub
          </span>
          <span className="text-pv-fern">Save ~{formatDollars(deal.money.comparisonFeeCents)}</span>
        </div>
        <p className="text-pv-small text-pv-muted">
          This estimate assumes a 30% fee. Actual fees vary.
        </p>
      </div>
      <p className="bg-pv-mint text-pv-note order-4 flex items-start gap-3 rounded-[14px] p-4 @min-[920px]/flow:order-none">
        <ShieldCheck aria-hidden className="text-pv-fern size-5 shrink-0" />
        {deal.sellerFirstName || "The seller"} has{" "}
        {formatTransferWindow(deal.transferWindowSeconds)} to send the ticket after you pay. Your
        payment stays on hold until the seat is verified, and refunds in full if the transfer window
        expires.
      </p>
      <div className="bg-pv-white py-2 max-[919px]:sticky max-[919px]:top-0 max-[919px]:z-10 [@media(max-height:500px)]:static">
        <Button
          className="w-full"
          icon={<Lock aria-hidden className="size-[19px]" />}
          onClick={buy}
        >
          Buy safely for {price}
        </Button>
      </div>
      <p className="text-pv-note text-pv-muted order-5">
        We'll ask for your ticket account email before you pay.
      </p>
    </div>
  );
}

function SellerLine({ name, completed }: { name: string; completed: number }) {
  return (
    <div className="order-3 flex items-center gap-3 @min-[920px]/flow:order-none">
      <span className="bg-pv-peach text-pv-action grid size-12 shrink-0 place-items-center rounded-full">
        <User aria-hidden className="size-6" />
      </span>
      <div className="flex flex-col">
        <p className="text-pv-body font-bold tracking-[-0.02em]">Sold by {name || "a fan"}</p>
        <p className="text-pv-note text-pv-muted">
          {completed > 0 ? pluralize(completed, "completed swap") : "No completed swaps yet"}
        </p>
      </div>
    </div>
  );
}

export function UnavailablePanel({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-[32px] leading-[1.1] font-extrabold tracking-[-0.05em]">{title}</h1>
      <p className="text-pv-lead text-pv-muted">{body}</p>
    </div>
  );
}
