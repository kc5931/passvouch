import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { OpenPanel, UnavailablePanel } from "~/components/deal/open-panel";
import {
  CancelledPanel,
  RefundedPanel,
  ReleasedPanel,
  SellerListedPanel,
} from "~/components/deal/outcomes";
import { SellerTracker } from "~/components/deal/seller-tracker";
import { BuyerTracker } from "~/components/deal/tracker";
import { DealDialog } from "~/components/deal/tracker-layout";
import { useDealActions } from "~/components/deal/use-deal-actions";
import type { DealActions } from "~/components/deal/use-deal-actions";
import { Page } from "~/components/layout/page";
import { SwapsContent } from "~/components/ticket/swaps-content";
import { InlineError, Skeleton } from "~/components/ui/status";
import { useMe } from "~/lib/auth";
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
  if (!NanoId.safeParse(dealId).success) return <UnavailablePanel />;
  return <DealScreen key={`${dealId}:${me?.user?.id ?? "visitor"}`} dealId={dealId} />;
}

function DealScreen({ dealId }: { dealId: string }) {
  const query = useQuery(dealQuery(dealId));
  const stream = useDealStream(dealId);
  const actions = useDealActions(dealId);
  const search = Route.useSearch();
  const deal = query.data;

  if (stream.closed) return <UnavailablePanel />;
  if (query.isPending)
    return (
      <Page width="narrow" className="py-8">
        <div aria-busy className="grid gap-5 md:grid-cols-2">
          <Skeleton className="h-56 rounded-3xl" />
          <Skeleton className="h-80 rounded-3xl" />
        </div>
      </Page>
    );
  if (!deal) {
    const failure = toApiFailure(query.error);
    if (failure.code === "NOT_FOUND" || failure.code === "FORBIDDEN") return <UnavailablePanel />;
    return (
      <Page className="py-8">
        <InlineError message={failure.message} onRetry={() => void query.refetch()} />
      </Page>
    );
  }
  const panel = (
    <DealPanel
      actions={actions}
      deal={deal}
      reconnecting={stream.reconnecting}
      startInCheckout={search.checkout === "1"}
      onRetry={() => void query.refetch()}
    />
  );
  const visitor = deal.viewerRole === "visitor";
  if (visitor && deal.status !== "cancelled") return panel;
  if (deal.viewerRole === "buyer" && ["pending_open", "open", "reserved"].includes(deal.status))
    return panel;
  return (
    <>
      {visitor ? null : <SwapsContent />}
      <DealDialog visitor={visitor}>{panel}</DealDialog>
    </>
  );
}
interface PanelProps {
  onRetry: () => void;
  deal: DealViewT;
  actions: DealActions;
  reconnecting: boolean;
  startInCheckout: boolean;
}

function DealPanel({ onRetry, deal, actions, reconnecting, startInCheckout }: PanelProps) {
  const participant = deal.viewerRole !== "visitor";
  const can = (action: DealViewT["actions"][number]) => deal.actions.includes(action);
  switch (deal.status) {
    case "pending_open":
    case "open":
    case "reserved":
      if (deal.viewerRole === "seller") return <SellerListedPanel actions={actions} deal={deal} />;
      if (can("fund"))
        return <OpenPanel deal={deal} fund={actions.fund} startInCheckout={startInCheckout} />;
      if (deal.status === "reserved") return <UnavailablePanel deal={deal} onRetry={onRetry} />;
      return <UnavailablePanel />;
    case "cancelled":
      return <CancelledPanel deal={deal} />;
    case "released":
      return participant ? <ReleasedPanel deal={deal} /> : <UnavailablePanel />;
    case "refunded":
      return participant ? <RefundedPanel deal={deal} /> : <UnavailablePanel />;
    default:
      if (deal.viewerRole === "buyer")
        return <BuyerTracker actions={actions} deal={deal} reconnecting={reconnecting} />;
      if (deal.viewerRole === "seller")
        return <SellerTracker actions={actions} deal={deal} reconnecting={reconnecting} />;
      return <UnavailablePanel />;
  }
}
