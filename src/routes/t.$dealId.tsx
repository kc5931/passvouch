import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { OpenPanel, UnavailablePanel } from "~/components/deal/open-panel";
import {
  CancelledPanel,
  RefundedPanel,
  ReleasedPanel,
  SellerListedPanel,
} from "~/components/deal/outcomes";
import { SellerTracker } from "~/components/deal/seller-tracker";
import { BuyerTracker } from "~/components/deal/tracker";
import { useDealActions } from "~/components/deal/use-deal-actions";
import type { DealActions } from "~/components/deal/use-deal-actions";
import { EmptyNotice, TaskLayout } from "~/components/layout/page";
import { Pass, TicketStub } from "~/components/ticket/pass";
import { buttonStyles } from "~/components/ui/button";
import { InlineError, Skeleton } from "~/components/ui/status";
import { useMe } from "~/lib/auth";
import { isTerminal, isTracking } from "~/lib/deal-copy";
import { toApiFailure } from "~/lib/errors";
import { dealQuery, isBrowser } from "~/lib/queries";
import { useDealStream } from "~/lib/use-deal-stream";
import { NanoId } from "~/shared/schemas";
import type { DealViewT } from "~/shared/schemas";

export const Route = createFileRoute("/t/$dealId")({
  validateSearch: (search: Record<string, unknown>): { checkout?: "1" } =>
    search.checkout === "1" ? { checkout: "1" } : {},
  head: () => ({ meta: [{ title: "Ticket swap | PassVouch" }] }),
  loader: ({ context, params }) => {
    if (isBrowser && NanoId.safeParse(params.dealId).success)
      void context.queryClient.prefetchQuery(dealQuery(params.dealId));
  },
  component: DealPage,
});

function DealPage() {
  const { dealId } = Route.useParams();
  const { data: me } = useMe();
  if (!NanoId.safeParse(dealId).success) return <Missing />;
  return <DealScreen key={`${dealId}:${me?.user?.id ?? "visitor"}`} dealId={dealId} />;
}

function Missing() {
  return (
    <EmptyNotice
      action={
        <Link className={buttonStyles("primary")} to="/browse">
          Browse open swaps
        </Link>
      }
      body="The link may be wrong, or the listing was removed."
      title="We couldn't find that deal"
    />
  );
}

function DealScreen({ dealId }: { dealId: string }) {
  const query = useQuery(dealQuery(dealId));
  const stream = useDealStream(dealId);
  const actions = useDealActions(dealId);
  const search = Route.useSearch();
  const deal = query.data;

  if (stream.closed) return <Missing />;
  if (query.isPending)
    return (
      <TaskLayout
        pass={<Skeleton className="mx-auto h-[540px] w-full max-w-[458px] rounded-[28px]" />}
        panel={
          <div aria-busy className="flex flex-col gap-4">
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        }
      />
    );
  if (!deal) {
    const failure = toApiFailure(query.error);
    if (failure.code === "NOT_FOUND" || failure.code === "FORBIDDEN") return <Missing />;
    return (
      <TaskLayout
        pass={<Skeleton className="mx-auto h-[540px] w-full max-w-[458px] rounded-[28px]" />}
        panel={<InlineError message={failure.message} onRetry={() => void query.refetch()} />}
      />
    );
  }
  const compact =
    isTracking(deal.status) || isTerminal(deal.status) || deal.viewerRole === "seller";
  return (
    <TaskLayout
      artRight={compact}
      compact={compact}
      pass={
        <Pass
          kind={isTerminal(deal.status) ? "price" : "entry"}
          priceCents={deal.money.priceCents}
          ticket={deal.ticket}
        />
      }
      panel={
        <>
          {compact ? (
            <div className="mb-5 @min-[920px]/flow:hidden">
              <TicketStub ticket={deal.ticket} />
            </div>
          ) : null}
          <DealPanel
            actions={actions}
            deal={deal}
            reconnecting={stream.reconnecting}
            startInCheckout={search.checkout === "1"}
          />
        </>
      }
    />
  );
}

interface PanelProps {
  deal: DealViewT;
  actions: DealActions;
  reconnecting: boolean;
  startInCheckout: boolean;
}

function DealPanel({ deal, actions, reconnecting, startInCheckout }: PanelProps) {
  const participant = deal.viewerRole !== "visitor";
  const can = (action: DealViewT["actions"][number]) => deal.actions.includes(action);
  switch (deal.status) {
    case "pending_open":
    case "open":
    case "reserved":
      if (deal.viewerRole === "seller") return <SellerListedPanel actions={actions} deal={deal} />;
      if (can("fund"))
        return <OpenPanel deal={deal} fund={actions.fund} startInCheckout={startInCheckout} />;
      if (deal.status === "reserved")
        return <UnavailablePanel body="Try again in a moment." title="Someone is checking out" />;
      return (
        <UnavailablePanel
          body="It may have been sold or removed."
          title="This pass isn't available anymore"
        />
      );
    case "cancelled":
      return <CancelledPanel deal={deal} />;
    case "released":
      return participant ? <ReleasedPanel deal={deal} /> : <Gone />;
    case "refunded":
      return participant ? <RefundedPanel deal={deal} /> : <Gone />;
    default:
      if (deal.viewerRole === "buyer")
        return <BuyerTracker actions={actions} deal={deal} reconnecting={reconnecting} />;
      if (deal.viewerRole === "seller")
        return <SellerTracker actions={actions} deal={deal} reconnecting={reconnecting} />;
      return <Gone />;
  }
}

function Gone() {
  return (
    <UnavailablePanel
      body="It may have been sold or removed."
      title="This pass isn't available anymore"
    />
  );
}
