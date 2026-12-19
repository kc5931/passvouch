import { createFileRoute } from "@tanstack/react-router";

import { ListingFlow } from "~/components/create/listing-flow";
import { RequireSession } from "~/components/layout/page";
import { useViewerId } from "~/lib/auth";

export const Route = createFileRoute("/create")({
  head: () => ({ meta: [{ title: "Sell a ticket | PassVouch" }] }),
  component: CreatePage,
});

function CreatePage() {
  const viewerId = useViewerId();
  return (
    <RequireSession reason="Sign in to verify your purchase receipt and choose the seat you want to sell.">
      <ListingFlow key={viewerId} />
    </RequireSession>
  );
}
