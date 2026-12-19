import { useQuery } from "@tanstack/react-query";

import { SellerListedPanel } from "~/components/deal/outcomes";
import { DealDialog } from "~/components/deal/tracker-layout";
import { useDealActions } from "~/components/deal/use-deal-actions";
import { SwapsContent } from "~/components/ticket/swaps-content";
import { dealQuery } from "~/lib/queries";
import { useDealStream } from "~/lib/use-deal-stream";
import type { DealViewT } from "~/shared/schemas";

export function ShareState({ deal: initial, shareUrl }: { deal: DealViewT; shareUrl: string }) {
  useDealStream(initial.id);
  const actions = useDealActions(initial.id);
  const { data } = useQuery({ ...dealQuery(initial.id), initialData: initial });
  return (
    <>
      <SwapsContent />
      <DealDialog>
        <SellerListedPanel deal={data} actions={actions} shareUrl={shareUrl} />
      </DealDialog>
    </>
  );
}
