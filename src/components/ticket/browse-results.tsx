import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Info, ShieldCheck } from "lucide-react";

import { HelpButton } from "~/components/home/help";
import { BrowseSpot } from "~/components/ticket/browse-art";
import { BrowseCards, SingleSeat } from "~/components/ticket/cards";
import { Button, buttonStyles } from "~/components/ui/button";
import { LiveStatus, Skeleton } from "~/components/ui/status";
import { personaOf, useHealth, useMe } from "~/lib/auth";
import { pluralize } from "~/lib/format";
import { publicDealsQuery } from "~/lib/queries";
import type { PublicListInput } from "~/lib/queries";
import { cn } from "~/lib/utils";

export function BrowseResults({
  demo,
  provider,
  sort,
  query,
  onClear,
  onBroaden,
}: Pick<RecoveryProps, "demo" | "provider" | "onClear" | "onBroaden"> & {
  sort: PublicListInput["sort"];
  query: string;
}) {
  const input: PublicListInput = {
    query: query || undefined,
    provider,
    sort,
    limit: 24,
  };
  const feed = useQuery(publicDealsQuery(input));
  const filtered = query !== "" || provider !== "all";
  const items = (feed.data?.items ?? []).filter((deal) => deal.isPublic && deal.status === "open");

  const single = items.length === 1;
  const failed = feed.isError && !feed.data;
  const loading = feed.isPending || (feed.isPlaceholderData && !items.length);
  const count = single
    ? filtered
      ? "1 matching seat"
      : "1 seat shown"
    : `${pluralize(items.length, "seat")} shown`;
  const verified = single && items[0]?.ticket.provider !== "demo";

  return (
    <>
      <LiveStatus>
        {feed.isSuccess && !feed.isPlaceholderData
          ? items.length
            ? count
            : filtered
              ? "No matching seats"
              : "No public listings"
          : ""}
      </LiveStatus>
      <div aria-busy={feed.isFetching || undefined} className="mt-[13px] md:mt-[29px]">
        {loading ? (
          <div className="grid gap-3">
            {[0, 1, 2].map((slot) => (
              <Skeleton key={slot} className="h-32 rounded-[19px]" />
            ))}
          </div>
        ) : failed || !items.length ? (
          <Recovery
            failed={failed}
            demo={demo}
            provider={provider}
            hasQuery={!!query}
            onClear={onClear}
            onBroaden={onBroaden}
            onRetry={() => void feed.refetch()}
          />
        ) : (
          <div
            className={cn(
              "transition-opacity duration-150 motion-reduce:transition-none",
              feed.isPlaceholderData && "opacity-70",
            )}
          >
            <div className="mb-3 flex min-h-[21px] items-center justify-between gap-1 md:mb-4 md:min-h-7">
              <p className="leading-tight font-bold tracking-[-0.032em] md:text-[21px]">{count}</p>
              <HelpButton
                topic={verified ? "how" : "fees"}
                className="pv-hit relative flex items-center gap-1 text-sm font-semibold text-(--app-ok) hover:underline md:text-base"
              >
                <ShieldCheck aria-hidden className="size-4" />
                {verified ? "Receipt verified" : "No buyer fees"}
                <Info aria-hidden className="size-3.5 md:hidden" />
              </HelpButton>
            </div>
            {single && items[0] ? <SingleSeat deal={items[0]} /> : <BrowseCards items={items} />}
          </div>
        )}
      </div>
    </>
  );
}

interface RecoveryProps {
  failed: boolean;
  demo: boolean;
  provider: PublicListInput["provider"];
  hasQuery: boolean;
  onClear: () => void;
  onBroaden: () => void;
  onRetry: () => void;
}

function Recovery({
  failed,
  demo,
  provider,
  hasQuery,
  onClear,
  onBroaden,
  onRetry,
}: RecoveryProps) {
  const broaden = provider !== "all";
  const filtered = hasQuery || broaden;
  const health = useHealth();
  const viewer = useMe();
  const demoOnly = demo && !health.data?.emailPassword && health.data?.social.length === 0;
  const switchAccount = demoOnly && personaOf(viewer.data?.user?.name) === "buyer";
  const heading = failed
    ? "Tickets didn’t load"
    : filtered
      ? "No matching seats"
      : "No public listings";
  function guidance() {
    if (failed)
      return filtered
        ? "Your search and filters will stay in place when you try again."
        : "Try loading the latest public listings again.";
    if (!filtered && health.data?.emailPassword)
      return "List a sample ticket publicly, then use a second test account to buy it.";
    if (!filtered)
      return demoOnly
        ? "As Sam, use a sample receipt and list the seat publicly. Switch to Bea in Account to buy it."
        : "If a seller sent you a ticket link, open it directly to check availability.";
    if (!broaden) return "Try a different event, venue or section.";
    if (demo) return "Include all providers in this search.";
    const other = provider === "axs" ? "Ticketmaster" : "AXS";
    return hasQuery
      ? `Include ${other} without changing your search.`
      : `Include ${other} to broaden your search.`;
  }
  const action = failed
    ? "Try again"
    : !broaden
      ? "Clear filters"
      : demo
        ? "Search all providers"
        : "Search both providers";
  return (
    <div className="grid justify-items-center gap-[19px] px-1 pt-[66px] text-center md:gap-[27px] md:pt-[76px] [@media(max-height:720px)]:gap-3 [@media(max-height:720px)]:pt-3">
      <BrowseSpot kind={failed ? "error" : filtered ? "search" : "sell"} />
      <div className="grid gap-2.5" role={failed ? "alert" : undefined}>
        <h2 className="text-[26px] leading-[1.15] font-bold tracking-[-0.034em] md:text-[34px]">
          {heading}
        </h2>
        <p className="text-pv-muted mx-auto max-w-[320px] leading-[1.47] text-balance md:max-w-[420px] md:text-lg">
          {guidance()}
        </p>
      </div>
      <div
        className={cn(
          "mt-[3px] grid max-w-full gap-1 md:w-[240px]",
          filtered && !failed ? "w-[228px]" : "w-[190px]",
        )}
      >
        {failed || filtered ? (
          <Button onClick={failed ? onRetry : broaden ? onBroaden : onClear}>{action}</Button>
        ) : switchAccount ? (
          <Link className={buttonStyles()} to="/account">
            Open Account
          </Link>
        ) : (
          <Link className={buttonStyles()} to="/create">
            Sell a ticket
          </Link>
        )}
        {!failed && broaden && hasQuery ? (
          <Button onClick={onClear} variant="link">
            Clear search and filters
          </Button>
        ) : null}
        <HelpButton
          topic="how"
          className="text-pv-action flex min-h-11 items-center justify-center gap-1.5 text-[15px] font-semibold hover:underline md:hidden"
        >
          <Info aria-hidden className="size-4" />
          How buying works
        </HelpButton>
      </div>
    </div>
  );
}
