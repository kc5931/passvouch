import { useNavigate } from "@tanstack/react-router";
import { Lock, ShieldCheck, User } from "lucide-react";
import { useState } from "react";

import { CheckoutDialog } from "~/components/deal/checkout";
import type { DealActions } from "~/components/deal/use-deal-actions";
import { Button } from "~/components/ui/button";
import { useViewerId } from "~/lib/auth";
import { pluralize } from "~/lib/format";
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

  return (
    <div className="flex flex-col gap-6 pb-28 md:pb-0">
      <SellerLine completed={deal.sellerCompletedSwaps} name={deal.sellerFirstName} />
      <div className="flex flex-col gap-2">
        <p className="pv-tnum text-[56px] leading-none font-extrabold tracking-[-0.06em]">
          {price}
        </p>
        <p className="text-pv-body text-pv-muted">All in. No buyer fee.</p>
        <p className="pv-tnum text-pv-note text-pv-fern font-semibold">
          Est. {formatDollars(deal.money.priceCents + deal.money.comparisonFeeCents)} on StubHub,
          save ~{formatDollars(deal.money.comparisonFeeCents)}
        </p>
      </div>
      <p className="bg-pv-mint text-pv-note text-pv-ink flex items-start gap-3 rounded-[18px] p-4 font-semibold">
        <ShieldCheck aria-hidden className="text-pv-fern mt-0.5 size-5 shrink-0" />
        Your payment is held. If the ticket doesn't arrive or the seat is wrong, you get a full
        refund.
      </p>
      <div className="border-pv-line bg-pv-paper/95 pb-safe-or-4 fixed inset-x-0 bottom-0 z-30 border-t p-4 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0 md:pb-0 md:backdrop-blur-none">
        <Button
          className="w-full"
          icon={<Lock aria-hidden className="size-[19px]" />}
          onClick={buy}
        >
          Buy safely for {price}
        </Button>
      </div>
      {viewerId === null ? null : (
        <CheckoutDialog deal={deal} fund={fund} onOpenChange={setCheckout} open={checkout} />
      )}
    </div>
  );
}

function SellerLine({ name, completed }: { name: string; completed: number }) {
  return (
    <div className="flex items-center gap-3">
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
