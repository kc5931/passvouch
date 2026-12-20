import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Plus, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";

import { TicketPrint } from "~/components/ticket/print";
import { BaseScanLink } from "~/components/ui/base-scan-link";
import { Button } from "~/components/ui/button";
import { useHealth, useMe, useViewerId } from "~/lib/auth";
import { failureData, toApiFailure } from "~/lib/errors";
import { formatClockTime } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { api, meQuery, walletQuery } from "~/lib/queries";
import { useNow, instantMs } from "~/lib/use-countdown";
import { cn } from "~/lib/utils";
type WalletViewT = Awaited<ReturnType<ReturnType<typeof api>["wallet"]["get"]>>;
const SUBTITLE = "text-xl font-[665] leading-[1.13] tracking-[-0.016em] md:text-[23px]";
const NOTE = "text-pv-muted text-[15px] leading-[1.42] text-pretty md:text-base";
const ERROR = "text-[15px] font-medium text-(--app-wine)";
export function AccountPass({ children }: { children: ReactNode }) {
  const me = useMe();
  const wallet = useQuery(walletQuery(me.data?.user?.id ?? null));
  const health = useHealth();
  const data = wallet.data;
  const ready = data && !wallet.isError && me.data?.balanceReady;
  const loading = wallet.isPending || wallet.isFetching || me.isFetching;
  const testMode = ready ? data.testMode : health.data?.chainId !== 8453;
  async function retry() {
    if (!me.data?.balanceReady) await me.refetch();
    await wallet.refetch();
  }
  return (
    <section className="flex flex-col gap-2 md:gap-3">
      <div className="overflow-hidden rounded-[21px] md:rounded-3xl">
        {ready || loading ? (
          <Balance data={ready ? data : undefined} testMode={testMode} />
        ) : (
          <div className="bg-pv-white border-pv-line flex flex-col items-start gap-[15px] rounded-t-[21px] border px-4 py-[21px] md:rounded-t-3xl md:px-[25px] md:py-[34px]">
            <h2 className={SUBTITLE}>We couldn’t load your balance.</h2>
            <Button
              variant="secondary"
              icon={<RotateCcw aria-hidden className="size-[18px]" />}
              onClick={() => void retry()}
            >
              Retry
            </Button>
          </div>
        )}
        {children}
      </div>
      {ready || loading ? (
        testMode ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-pv-muted text-sm md:text-[15px]">Demo funds have no cash value.</p>
            {ready ? <BaseScanLink publicAddress={data.publicAddress} /> : null}
          </div>
        ) : (
          <p className={NOTE}>Use your balance to buy tickets. It includes payouts and refunds.</p>
        )
      ) : null}
    </section>
  );
}

function Balance({ data, testMode }: { data: WalletViewT | undefined; testMode: boolean }) {
  const amount = data ? formatDollars(data.balanceCents) : "";
  const faucet = testMode ? data?.faucet : null;
  return (
    <>
      <div
        className={cn(
          "@container relative isolate flex flex-col justify-center gap-1.5 overflow-hidden bg-(--app-peacock) px-5 py-5 text-(--app-cream) md:min-h-[188px] md:px-[26px]",
          testMode ? "min-h-[115px]" : "min-h-[130px]",
        )}
      >
        <TicketPrint
          title="Balance"
          variant="sun"
          className={cn(
            "absolute -end-6 -bottom-[15px] -z-10 md:-end-[27px] md:size-[217px]",
            testMode ? "size-[min(133px,38vw)]" : "size-[min(159px,38vw)]",
            amount.length > 10 && "opacity-25",
          )}
        />
        <h2 className="font-[620] md:text-[19px]">
          {testMode ? "Demo balance" : "PassVouch balance"}
        </h2>
        <p
          className={cn(
            "font-[690] tracking-[-0.024em]",
            amount.length > 7
              ? "text-[clamp(22px,8cqw,42px)]"
              : "text-[min(42px,12cqw)] md:text-[min(56px,12cqw)]",
            "leading-[1.05]",
          )}
        >
          {data ? (
            amount
          ) : (
            <span className="block h-[1.05em] w-[3em] rounded-lg bg-current/20">
              <span className="sr-only">Loading your balance</span>
            </span>
          )}
        </p>
      </div>
      {data && faucet ? (
        <Funding balance={data.balanceCents} faucet={faucet} />
      ) : !data && testMode ? (
        <div aria-hidden className="h-12 bg-(--app-pistachio)" />
      ) : null}
    </>
  );
}

export function Funding({
  balance,
  faucet,
}: {
  balance: number;
  faucet: NonNullable<WalletViewT["faucet"]>;
}) {
  const queryClient = useQueryClient();
  const viewerId = useViewerId();
  const claim = useMutation({
    mutationFn: () => api().wallet.claimTestnetFunds({}),
    onSuccess: (next) => {
      if (!viewerId || queryClient.getQueryData(meQuery.queryKey)?.user?.id !== viewerId) return;
      queryClient.setQueryData(walletQuery(viewerId).queryKey, next);
    },
  });
  const now = useNow();
  const failure = claim.isError ? toApiFailure(claim.error) : null;
  const cooldown = failure ? failureData(failure, "FAUCET_COOLDOWN") : null;
  const nextAt = cooldown?.nextAvailableAt ?? faucet.nextAvailableAt;
  const full = balance >= faucet.capCents;
  const waiting = nextAt !== null && instantMs(nextAt) > now;
  const failed = failure && !cooldown;
  const amount = formatDollars(faucet.amountCents);
  const Icon = full ? Check : waiting || failed ? RotateCcw : Plus;
  return (
    <>
      <Button
        attached
        type="button"
        busy={claim.isPending}
        disabled={full || waiting}
        onClick={() => claim.mutate()}
        icon={<Icon aria-hidden className="size-[19px]" />}
        className={cn(
          "w-full justify-start rounded-none px-4 py-2 text-start font-[635] tracking-[-0.006em] shadow-none disabled:opacity-100 md:px-6 md:text-lg",
          full || waiting
            ? "bg-pv-mint text-pv-fern md:bg-pv-mint md:text-pv-fern disabled:brightness-100"
            : "bg-(--app-pistachio) text-(--app-peacock) md:bg-(--app-pistachio) md:text-(--app-peacock)",
        )}
      >
        {full
          ? "Demo balance full"
          : waiting && nextAt
            ? `Add more at ${formatClockTime(nextAt)}`
            : failed
              ? `Retry adding ${amount}`
              : `Add ${amount} in demo funds`}
        {!full && !waiting ? (
          <ArrowRight aria-hidden className="ms-auto size-[19px] shrink-0" />
        ) : null}
      </Button>
      <output className="sr-only">{claim.isSuccess ? "Demo funds added" : ""}</output>
      {failed ? (
        <p role="alert" className={cn(ERROR, "bg-pv-recess px-[15px] pt-[11px] md:px-6 md:pt-4")}>
          {failure.message}
        </p>
      ) : null}
    </>
  );
}
