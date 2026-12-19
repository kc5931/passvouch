import { createFileRoute } from "@tanstack/react-router";

import { RequireSession } from "~/components/layout/page";
import { SwapsContent } from "~/components/ticket/swaps-content";

export const Route = createFileRoute("/swaps")({
  validateSearch: (search: Record<string, unknown>): { role?: string } => ({
    ...(typeof search.role === "string" && { role: search.role }),
  }),
  head: () => ({ meta: [{ title: "My Swaps | PassVouch" }] }),
  component: SwapsPage,
});

function SwapsPage() {
  return (
    <RequireSession reason="Sign in to see the tickets you're buying and selling.">
      <SwapsContent />
    </RequireSession>
  );
}
