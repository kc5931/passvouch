import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { sileo } from "sileo";

import { Pass } from "~/components/ticket/pass";
import { Button, buttonStyles } from "~/components/ui/button";
import { ConfirmDialog } from "~/components/ui/dialog";
import { InlineError, LiveStatus } from "~/components/ui/status";
import { toApiFailure } from "~/lib/errors";
import { formatDollars } from "~/lib/money";
import { api, dealQuery, keys, PUBLIC_PREFIX } from "~/lib/queries";
import { useDealStream } from "~/lib/use-deal-stream";
import type { DealViewT } from "~/shared/schemas";

/** The finished listing: copyable link, visibility, seller payout and a quiet way out. */
export function ShareState({ deal: initial, shareUrl }: { deal: DealViewT; shareUrl: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  useDealStream(initial.id);
  const { data } = useQuery({ ...dealQuery(initial.id), initialData: initial });
  const deal = data;
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const cancel = useMutation({
    mutationFn: () => api().deals.cancel({ dealId: deal.id }),
    onSuccess: () => {
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: keys.mineAll });
      void queryClient.invalidateQueries({ queryKey: [PUBLIC_PREFIX, "deals"] });
      sileo.success({ title: "Listing cancelled" });
      void router.navigate({ to: "/swaps" });
    },
  });

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setCopyFailed(false);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  }

  const preparing = deal.status === "pending_open";
  const canCancel = deal.actions.includes("cancel");
  return (
    <div className="pv-container">
      <div className="flex min-h-[min(732px,calc(100dvh-164px))] flex-col justify-center gap-8 @[900px]:grid @[900px]:grid-cols-[minmax(0,458px)_minmax(0,448px)] @[900px]:items-center @[900px]:justify-center @[900px]:gap-x-[clamp(40px,8vw,124px)]">
        <div className="mx-auto w-full max-w-[458px]">
          <Pass kind="price" priceCents={deal.money.priceCents} ticket={deal.ticket} />
        </div>
        <div className="flex flex-col gap-5">
          <h1 className="text-[40px] leading-[1.05] font-extrabold tracking-[-0.055em]">
            {preparing ? "Preparing your link" : "Your link is ready"}
          </h1>
          <p className="text-pv-lead text-pv-muted">
            {deal.isPublic
              ? "Anyone browsing Open Swaps can find it, and anyone with the link can buy."
              : "Only people with the link can see it. Send it to the fan you're selling to."}
          </p>
          <LiveStatus>{preparing ? "Preparing your link" : "Your link is ready"}</LiveStatus>
          <p
            className="border-pv-line bg-pv-white text-pv-note rounded-[18px] border p-4 font-semibold break-all select-all"
            data-testid="share-url"
          >
            {shareUrl}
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
          {copyFailed ? (
            <p className="text-pv-note text-pv-muted">
              Couldn't copy. Select the link above and copy it.
            </p>
          ) : null}
          <p className="border-pv-line text-pv-body flex items-baseline justify-between gap-4 border-t pt-4">
            <span className="text-pv-muted">You receive</span>
            <span className="pv-tnum text-[24px] font-extrabold tracking-[-0.04em]">
              {formatDollars(deal.money.sellerPayoutCents)}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-x-4">
            <Link className={buttonStyles("link")} params={{ dealId: deal.id }} to="/t/$dealId">
              View swap
            </Link>
            {canCancel ? (
              <Button onClick={() => setConfirming(true)} variant="quiet">
                Cancel listing
              </Button>
            ) : null}
          </div>
          {cancel.isError ? <InlineError message={toApiFailure(cancel.error).message} /> : null}
        </div>
      </div>
      <ConfirmDialog
        busy={cancel.isPending}
        confirmLabel="Cancel listing"
        cancelLabel="Keep listing"
        description={`Your link will stop working. Nobody is charged. This is for Section ${deal.ticket.section}, Row ${deal.ticket.row}, Seat ${deal.ticket.seat}.`}
        onConfirm={() => cancel.mutate()}
        onOpenChange={setConfirming}
        open={confirming}
        title="Cancel listing?"
      />
    </div>
  );
}
