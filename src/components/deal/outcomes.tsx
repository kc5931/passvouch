import { Link } from "@tanstack/react-router";
import { CalendarPlus, Check, Ticket, Wallet } from "lucide-react";
import type { ReactNode } from "react";

import {
  bodyText,
  DealSheet,
  Heading,
  noteText,
  ProviderLink,
  SwapsLink,
} from "~/components/deal/tracker-layout";
import { duration, PriceLine, Seats } from "~/components/deal/tracker-parts";
import { BaseScanLink } from "~/components/ui/base-scan-link";
import { buttonStyles } from "~/components/ui/button";
import { calendarFileUrl, PROVIDER_LABEL } from "~/lib/format";
import type { DealViewT } from "~/shared/schemas";

export { SellerListedPanel } from "~/components/deal/listing-sheet";

interface OutcomeProps {
  deal: DealViewT;
}

function Receipt({
  deal,
  title,
  description,
  children,
}: OutcomeProps & { title: string; description: string; children: ReactNode }) {
  const cancelled = deal.status === "cancelled";
  const kind = cancelled ? "Listing" : deal.viewerRole === "buyer" ? "Purchase" : "Sale";
  const badge = cancelled ? null : (
    <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-(--app-pistachio) text-(--app-peacock)">
      <Check aria-hidden className="size-[18px]" />
    </span>
  );
  return (
    <DealSheet deal={deal} label={`${kind} / ${PROVIDER_LABEL[deal.ticket.provider]}`}>
      <div className="flex flex-col gap-2">
        <Heading success={badge}>{title}</Heading>
        <p className={bodyText}>{description}</p>
      </div>
      <div className="flex flex-col gap-2">
        {deal.resolution?.reason === "seat_mismatch_proven" ? (
          <p className="text-[15px] font-[630]">Listed seat</p>
        ) : null}
        <Seats ticket={deal.ticket} />
      </div>
      {children}
    </DealSheet>
  );
}

function BalanceLink() {
  return (
    <Link className={buttonStyles()} to="/account">
      View balance <Wallet aria-hidden className="size-[18px]" />
    </Link>
  );
}

function MySwaps() {
  return (
    <Link className={buttonStyles()} to="/swaps">
      My swaps <Ticket aria-hidden className="size-[18px]" />
    </Link>
  );
}

export function ReleasedPanel({ deal }: OutcomeProps) {
  const buyer = deal.viewerRole === "buyer";
  const { money, ticket } = deal;
  const description =
    deal.resolution?.reason === "claim_finalized"
      ? "The review ended without a verified seat mismatch."
      : buyer
        ? "You confirmed that you received the ticket."
        : "The buyer confirmed they received the ticket.";
  return (
    <Receipt
      deal={deal}
      title={buyer ? "Payment released" : "Payout released"}
      description={description}
    >
      {buyer ? (
        <>
          <dl className="flex flex-col gap-2">
            <PriceLine label="Buyer fee" cents={0} />
            <PriceLine label="You paid" cents={money.priceCents} total />
          </dl>
          <BaseScanLink deal={deal} />
          <div className="flex flex-col gap-3">
            <ProviderLink primary provider={ticket.provider} />
            <a
              className={buttonStyles("secondary")}
              download={`${ticket.eventName}.ics`}
              href={calendarFileUrl(ticket)}
            >
              Add to calendar <CalendarPlus aria-hidden className="size-[18px]" />
            </a>
          </div>
        </>
      ) : (
        <>
          <dl className="flex flex-col gap-3">
            <PriceLine label="Ticket price" cents={money.priceCents} />
            <PriceLine label="PassVouch fee (1%)" cents={-money.feeCents} />
            <PriceLine label="Your payout" cents={money.sellerPayoutCents} total separated />
          </dl>
          <p className={noteText}>We added the payout to your PassVouch balance.</p>
          <BaseScanLink deal={deal} />
          <BalanceLink />
          <SwapsLink />
        </>
      )}
    </Receipt>
  );
}

function refundReason(deal: DealViewT) {
  const { deadlines, ticket } = deal;
  const buyer = deal.viewerRole === "buyer";
  const provider = ticket.provider === "demo" ? "demo" : PROVIDER_LABEL[ticket.provider];
  switch (deal.resolution?.reason) {
    case "seat_mismatch_proven":
      return buyer
        ? `Your ${provider} acceptance email showed a different seat from the one you bought.`
        : `The buyer’s ${provider} acceptance email showed a different seat from the one listed.`;
    case "seller_refunded": {
      const refund = buyer ? "The seller refunded your payment." : "You refunded the buyer.";
      return ticket.provider === "demo"
        ? refund
        : `${refund} This doesn’t cancel a transfer in ${provider}.`;
    }
    case "transfer_window_expired":
      return `${buyer ? "The seller" : "You"} didn’t mark the ticket as sent before the transfer deadline.`;
    case "inspect_window_expired": {
      const inspection = duration(deal.timeline.transferMarkedAt, deadlines.inspectBy, true);
      const wait = duration(deadlines.inspectBy, deadlines.refundableAt, true);
      if (!inspection || !wait) return "The ticket check ended without payment being released.";
      return `The ${inspection} ticket check and the ${wait} wait ended without payment being released.`;
    }
    default:
      return "The full payment went back to the buyer.";
  }
}

export function RefundedPanel({ deal }: OutcomeProps) {
  const buyer = deal.viewerRole === "buyer";
  return (
    <Receipt
      deal={deal}
      title={buyer ? "Full refund" : "Buyer refunded"}
      description={refundReason(deal)}
    >
      <div className="flex flex-col gap-2">
        <dl className="flex flex-col gap-2">
          <PriceLine
            label={buyer ? "Your refund" : "Refund to buyer"}
            cents={deal.money.priceCents}
            total
          />
          {!buyer ? <PriceLine label="Your payout" cents={0} /> : null}
        </dl>
        <p className={noteText}>
          We returned the payment to {buyer ? "your" : "the buyer’s"} PassVouch balance.
        </p>
      </div>
      <BaseScanLink deal={deal} />
      <div className="flex flex-col gap-3">
        {buyer ? <BalanceLink /> : <MySwaps />}
        <Link className={buttonStyles("secondary")} to="/browse">
          Browse tickets
        </Link>
      </div>
    </Receipt>
  );
}

export function CancelledPanel({ deal }: OutcomeProps) {
  const seller = deal.viewerRole === "seller";
  return (
    <Receipt
      deal={deal}
      title="Listing cancelled"
      description={`${seller ? "You" : "The seller"} cancelled the listing before anyone paid. The link is closed and there’s no payout.`}
    >
      {seller ? (
        <MySwaps />
      ) : (
        <Link className={buttonStyles()} to="/browse">
          Browse tickets
        </Link>
      )}
    </Receipt>
  );
}
