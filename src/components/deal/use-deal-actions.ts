import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { EmailPick } from "~/components/email/email-source";
import { api, keys } from "~/lib/queries";
import { applyDealView, refreshRelated } from "~/lib/use-deal-stream";
import type { DealViewT } from "~/shared/schemas";

/**
 * Every deal mutation. Success applies the returned view, and a failure refetches once so the
 * screen reconciles with the server. Nothing here shows success before the server answers.
 */
export function useDealActions(dealId: string) {
  const queryClient = useQueryClient();
  const settle = (deal: DealViewT) => {
    applyDealView(queryClient, dealId, deal);
    refreshRelated(queryClient);
  };
  const reconcile = () => void queryClient.invalidateQueries({ queryKey: keys.deal(dealId) });
  const withDeal = { onSuccess: settle, onError: reconcile };

  const fund = useMutation({
    mutationFn: (emails: { ticketEmail: string; ticketEmailConfirm: string }) =>
      api().deals.fund({ dealId, ...emails }),
    ...withDeal,
  });
  const markTransferred = useMutation({
    mutationFn: () => api().deals.markTransferred({ dealId }),
    ...withDeal,
  });
  const confirmReceived = useMutation({
    mutationFn: () => api().deals.confirmReceived({ dealId }),
    ...withDeal,
  });
  const finalizeClaim = useMutation({
    mutationFn: () => api().deals.finalizeClaim({ dealId }),
    ...withDeal,
  });
  const refundExpired = useMutation({
    mutationFn: () => api().deals.refundExpired({ dealId }),
    ...withDeal,
  });
  const cancel = useMutation({ mutationFn: () => api().deals.cancel({ dealId }), ...withDeal });

  const claimResult = {
    onSuccess: (result: Awaited<ReturnType<ReturnType<typeof api>["deals"]["claimWithProof"]>>) => {
      if (result.status === "accepted") settle(result.deal);
    },
    onError: reconcile,
  };
  const claim = useMutation({
    mutationFn: (email: EmailPick) => api().deals.claimWithProof({ dealId, email }),
    ...claimResult,
  });
  const dispute = useMutation({
    mutationFn: (email: EmailPick) => api().deals.disputeWithProof({ dealId, email }),
    ...claimResult,
  });

  return {
    fund,
    markTransferred,
    confirmReceived,
    finalizeClaim,
    refundExpired,
    cancel,
    claim,
    dispute,
  };
}

export type DealActions = ReturnType<typeof useDealActions>;
