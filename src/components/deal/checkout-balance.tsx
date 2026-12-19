import { Link } from "@tanstack/react-router";
import { ArrowRight, CreditCard } from "lucide-react";

import { Funding } from "~/components/account/balance";
import { buttonStyles } from "~/components/ui/button";
import { formatDollars } from "~/lib/money";
import type { api } from "~/lib/queries";
import type { DealViewT } from "~/shared/schemas";

export function Balance({ balance, total }: { balance: number | undefined; total: string }) {
  return (
    <div className="border-pv-line flex flex-wrap items-center justify-between gap-2 border-t pt-3 md:pt-5">
      <div className="flex items-center gap-2 text-sm md:gap-3 md:text-base">
        <span className="grid size-9 place-items-center rounded-xl bg-(--app-glass) text-(--app-lilac) md:size-[42px]">
          <CreditCard aria-hidden className="size-[18px] md:size-5" />
        </span>
        <div>
          <p className="text-[15px] leading-tight font-bold tracking-tight md:text-lg">
            PassVouch balance
          </p>
          <p className="text-pv-muted mt-0.5">
            {balance === undefined ? "Checking balance…" : `${formatDollars(balance)} available`}
          </p>
        </div>
      </div>
      <div className="ms-auto text-end">
        <p className="text-[15px] leading-[1.2] font-bold tracking-tight md:text-lg">
          Total{" "}
          <strong className="ms-0.5 text-[23px] tracking-[-0.04em] md:text-[28px]">{total}</strong>
        </p>
        <p className="text-pv-muted text-sm md:text-base">$0 buyer fee</p>
      </div>
    </div>
  );
}

type BalanceInfo = Awaited<ReturnType<ReturnType<typeof api>["wallet"]["get"]>>;

export function Shortfall({ data, deal }: { data: BalanceInfo; deal: DealViewT }) {
  const faucet = data.testMode ? data.faucet : null;
  const total = deal.money.priceCents;
  const difference = total - data.balanceCents;
  return (
    <div role="alert" className="grid gap-3 rounded-[18px] bg-(--app-glass) p-4 md:p-5">
      <div className="grid gap-1.5">
        <h2 className="text-[23px] leading-tight font-bold tracking-[-0.04em] md:text-[26px]">
          You’re {formatDollars(difference)} short
        </h2>
        <p className="text-pv-muted text-[15px] leading-[1.36] md:text-base">
          You weren’t charged. {deal.status === "open" ? "The seat isn’t held. " : ""}
          {!faucet ? "PassVouch doesn’t accept deposits. " : ""}You can pay when your balance covers{" "}
          {formatDollars(total)}.
        </p>
      </div>
      {faucet ? (
        <div className="overflow-clip rounded-xl">
          <Funding balance={data.balanceCents} faucet={faucet} />
        </div>
      ) : null}
      <Link to="/account" className={buttonStyles(faucet ? "link" : "primary")}>
        View balance in Account <ArrowRight aria-hidden className="size-[18px]" />
      </Link>
    </div>
  );
}
