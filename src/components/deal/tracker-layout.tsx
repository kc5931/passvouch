import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";

import type { DealActions } from "~/components/deal/use-deal-actions";
import { buttonStyles } from "~/components/ui/button";
import { LiveStatus } from "~/components/ui/status";
import { PROVIDER_LABEL } from "~/lib/format";
import type { DealViewT } from "~/shared/schemas";
const PROVIDER_URL: Record<DealViewT["ticket"]["provider"], string | null> = {
  ticketmaster: "https://www.ticketmaster.com/",
  axs: "https://www.axs.com/",
  demo: null,
};

export interface TrackerProps {
  deal: DealViewT;
  actions: DealActions;
  reconnecting: boolean;
}

export function Heading({ title, body }: { title: string; body: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-[33px] leading-[1.06] font-extrabold tracking-[-0.029em] text-balance md:text-[42px]">
        {title}
      </h1>
      <p className="text-pv-body text-pv-muted">{body}</p>
    </div>
  );
}

export function ProviderLink({
  provider,
  primary,
}: {
  primary?: boolean;
  provider: DealViewT["ticket"]["provider"];
}) {
  const href = PROVIDER_URL[provider];
  if (!href) return null;
  return (
    <a
      className={buttonStyles(primary ? "primary" : "secondary")}
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      Open {PROVIDER_LABEL[provider]}
      <ArrowUpRight aria-hidden className="size-[18px]" />
    </a>
  );
}

export function Reconnecting({ on }: { on: boolean }) {
  return on ? (
    <p className="text-pv-note text-pv-muted font-semibold">Reconnecting to your swap</p>
  ) : (
    <LiveStatus />
  );
}
