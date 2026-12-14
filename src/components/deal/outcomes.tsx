import { Link } from "@tanstack/react-router";
import { ArrowUpRight, CalendarPlus, Check, Copy } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { StepBar } from "~/components/deal/tracker-parts";
import type { DealActions } from "~/components/deal/use-deal-actions";
import { Button, buttonStyles } from "~/components/ui/button";
import { ConfirmDialog } from "~/components/ui/dialog";
import { InlineError, LiveStatus } from "~/components/ui/status";
import { resolutionCopy } from "~/lib/deal-copy";
import { toApiFailure } from "~/lib/errors";
import { calendarFileUrl, formatSeatLine, PROVIDER_LABEL } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import type { DealViewT } from "~/shared/schemas";

function Summary({
  rows,
}: {
  rows: readonly { label: string; value: string; strong?: boolean }[];
}) {
  return (
    <dl className="bg-pv-recess ring-pv-line flex flex-col gap-3 rounded-[14px] p-5 ring-1">
      {rows.map((row) => (
        <div
          key={row.label}
          className={
            row.strong
              ? "border-pv-line flex items-baseline justify-between gap-4 border-t pt-3"
              : "flex items-baseline justify-between gap-4"
          }
        >
          <dt className={row.strong ? "text-pv-body font-bold" : "text-pv-note text-pv-muted"}>
            {row.label}
          </dt>
          <dd
            className={
              row.strong
                ? "pv-tnum m-0 text-[24px] font-extrabold tracking-[-0.04em]"
                : "pv-tnum text-pv-note m-0 font-bold"
            }
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Title({ children, body }: { children: ReactNode; body: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-[33px] leading-[1.06] font-extrabold tracking-[-0.029em] text-balance md:text-[42px]">
        {children}
      </h1>
      <p className="text-pv-lead text-pv-muted">{body}</p>
    </div>
  );
}

export function ReleasedPanel({ deal }: { deal: DealViewT }) {
  const buyer = deal.viewerRole === "buyer";
  const { money, ticket } = deal;
  if (!buyer)
    return (
      <div className="flex flex-col gap-6">
        <Title
          body={
            deal.resolution
              ? resolutionCopy(
                  deal.resolution.reason,
                  deal.viewerRole,
                  PROVIDER_LABEL[ticket.provider],
                )
              : ""
          }
        >
          You got paid
        </Title>
        <StepBar complete />
        <Summary
          rows={[
            { label: "Listed for", value: formatDollars(money.priceCents) },
            { label: "PassVouch fee (1%)", value: `-${formatDollars(money.feeCents)}` },
            { label: "Your payout", value: formatDollars(money.sellerPayoutCents), strong: true },
          ]}
        />
        <div className="flex flex-col gap-3">
          <Link className={buttonStyles("primary")} to="/account">
            View balance
          </Link>
          <Link className={buttonStyles("secondary")} to="/swaps">
            My Swaps
          </Link>
        </div>
      </div>
    );
  const href = {
    ticketmaster: "https://www.ticketmaster.com/",
    axs: "https://www.axs.com/",
    demo: null,
  }[ticket.provider];
  return (
    <div className="flex flex-col gap-6">
      <Title
        body={`${formatSeatLine(ticket)} is now in your ${PROVIDER_LABEL[ticket.provider]} account.`}
      >
        The ticket is yours
      </Title>
      <StepBar complete />
      <Summary
        rows={[
          { label: "You paid", value: formatDollars(money.priceCents), strong: true },
          {
            label: "Estimated buyer savings",
            value: `~${formatDollars(money.comparisonFeeCents)}`,
          },
        ]}
      />
      <p className="text-pv-small text-pv-muted">
        Estimated against a 30% marketplace fee. Actual fees vary.
      </p>
      <div className="flex flex-col gap-3">
        {href ? (
          <a
            className={buttonStyles("primary")}
            href={href}
            rel="noopener noreferrer"
            target="_blank"
          >
            Open {PROVIDER_LABEL[ticket.provider]} <ArrowUpRight aria-hidden className="size-5" />
          </a>
        ) : null}
        <a
          className={buttonStyles("secondary", "gap-2")}
          download={`${ticket.eventName}.ics`}
          href={calendarFileUrl(ticket)}
        >
          <CalendarPlus aria-hidden className="size-[18px]" />
          Add to calendar
        </a>
      </div>
    </div>
  );
}

export function RefundedPanel({ deal }: { deal: DealViewT }) {
  const buyer = deal.viewerRole === "buyer";
  const reason = deal.resolution
    ? resolutionCopy(deal.resolution.reason, deal.viewerRole, PROVIDER_LABEL[deal.ticket.provider])
    : "";
  const amount = formatDollars(deal.money.priceCents);
  return (
    <div className="flex flex-col gap-6">
      <Title body={reason}>{buyer ? "Full refund sent" : "The buyer was refunded"}</Title>
      <Summary
        rows={[
          {
            label: buyer ? "Returned to you" : "Returned to the buyer",
            value: amount,
            strong: true,
          },
          ...(buyer ? [] : [{ label: "Your payout", value: "$0" }]),
        ]}
      />
      {buyer ? (
        <p className="text-pv-note text-pv-muted">It's back in your PassVouch balance.</p>
      ) : null}
      <div className="flex flex-col gap-3">
        <Link className={buttonStyles("primary")} to={buyer ? "/account" : "/swaps"}>
          {buyer ? "View balance" : "My Swaps"}
        </Link>
        <Link className={buttonStyles("secondary")} to="/browse">
          Browse open swaps
        </Link>
      </div>
    </div>
  );
}

export function CancelledPanel({ deal }: { deal: DealViewT }) {
  const seller = deal.viewerRole === "seller";
  return (
    <div className="flex flex-col gap-6">
      <Title body="Nobody was charged and no payout is due.">Listing cancelled</Title>
      <Link className={buttonStyles("primary")} to={seller ? "/swaps" : "/browse"}>
        {seller ? "My Swaps" : "Browse open swaps"}
      </Link>
    </div>
  );
}

/** Seller's view before anyone has paid: share the link or cancel. */
export function SellerListedPanel({ deal, actions }: { deal: DealViewT; actions: DealActions }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const url = `${window.location.origin}/t/${deal.id}`;
  const preparing = deal.status === "pending_open";
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setFailed(false);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className="flex flex-col gap-6">
      <Title
        body={
          deal.status === "reserved"
            ? "Someone is checking out right now."
            : deal.isPublic
              ? "Anyone browsing Open Swaps can find it."
              : "Only people with the link can see it."
        }
      >
        {preparing
          ? "Preparing your link"
          : deal.status === "reserved"
            ? "A buyer is checking out"
            : "Your listing is live"}
      </Title>
      <p className="border-pv-line bg-pv-white text-pv-note rounded-[18px] border p-4 font-semibold break-all select-all">
        {url}
      </p>
      <Button
        disabled={preparing}
        icon={
          copied ? (
            <Check aria-hidden className="size-5" />
          ) : (
            <Copy aria-hidden className="size-5" />
          )
        }
        onClick={() => void copy()}
      >
        {copied ? "Copied" : "Copy swap link"}
      </Button>
      <LiveStatus>{copied ? "Link copied" : ""}</LiveStatus>
      {failed ? (
        <p className="text-pv-note text-pv-muted">
          Couldn't copy. Select the link above and copy it.
        </p>
      ) : null}
      <Summary
        rows={[
          {
            label: "You receive",
            value: formatDollars(deal.money.sellerPayoutCents),
            strong: true,
          },
        ]}
      />
      {deal.actions.includes("cancel") ? (
        <Button className="self-start" onClick={() => setConfirming(true)} variant="quiet">
          Cancel listing
        </Button>
      ) : null}
      {actions.cancel.isError ? (
        <InlineError message={toApiFailure(actions.cancel.error).message} />
      ) : null}
      <ConfirmDialog
        busy={actions.cancel.isPending}
        cancelLabel="Keep listing"
        confirmLabel="Cancel listing"
        description="Your link will stop working. Nobody is charged."
        onConfirm={() => actions.cancel.mutate()}
        onOpenChange={setConfirming}
        open={confirming}
        title="Cancel listing?"
      />
    </div>
  );
}
