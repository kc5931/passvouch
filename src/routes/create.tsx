import { createFileRoute } from "@tanstack/react-router";

import { ListingFlow } from "~/components/create/listing-flow";
import { Page, RequireSession } from "~/components/layout/page";

export const Route = createFileRoute("/create")({
  head: () => ({ meta: [{ title: "Sell a ticket | PassVouch" }] }),
  component: CreatePage,
});

function CreatePage() {
  return (
    <RequireSession reason="Sign in to list a ticket.">
      <Page className="py-8 md:py-12" width="task">
        <ListingFlow />
      </Page>
    </RequireSession>
  );
}
