import { ArrowUpRight } from "lucide-react";

import { useHealth } from "~/lib/auth";
import { AddressSchema, Hex32Schema } from "~/shared/schemas";
import type { DealViewT } from "~/shared/schemas";

type BaseScanTarget =
  | { publicAddress: string | null }
  | { deal: Pick<DealViewT, "viewerRole" | "status" | "transactionHash"> };

function destination(target: BaseScanTarget) {
  if ("publicAddress" in target) {
    const address = AddressSchema.safeParse(target.publicAddress);
    if (!address.success) return null;
    return { path: `address/${address.data}`, label: "View account on BaseScan" };
  }
  const { viewerRole, status, transactionHash } = target.deal;
  if (viewerRole === "visitor" || (status !== "released" && status !== "refunded")) return null;
  const hash = Hex32Schema.safeParse(transactionHash);
  if (!hash.success) return null;
  return { path: `tx/${hash.data}`, label: "View receipt on BaseScan" };
}

export function BaseScanLink(target: BaseScanTarget) {
  const health = useHealth();
  if (health.data?.chainId !== 84532) return null;
  const link = destination(target);
  if (!link) return null;
  return (
    <a
      className="pv-focus pv-hit pv-press text-pv-ink hover:text-pv-action inline-flex items-center gap-1 self-start text-[15px] font-semibold underline underline-offset-4"
      href={`https://sepolia.basescan.org/${link.path}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {link.label}
      <ArrowUpRight aria-hidden className="size-4 shrink-0" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
