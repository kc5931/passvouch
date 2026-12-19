import { useInfiniteQuery } from "@tanstack/react-query";
import type { InfiniteData, UseInfiniteQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Plus } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";

import { WalletSpot } from "~/components/ticket/browse-art";
import { ActiveSwap, PastSwap } from "~/components/ticket/swaps";
import { Button, buttonStyles } from "~/components/ui/button";
import { SortSelect } from "~/components/ui/select";
import { InlineError, Skeleton } from "~/components/ui/status";
import { mineSectionQuery } from "~/lib/queries";
import type { MineListInput } from "~/lib/queries";
import { useNow } from "~/lib/use-countdown";
import { cn } from "~/lib/utils";
import type { DealSummaryT } from "~/shared/schemas";

type Role = NonNullable<MineListInput["role"]>;

const ROLES = ["all", "buying", "selling"] as const;
const ROLE_OPTIONS = [
  { value: "all", label: "All swaps" },
  { value: "buying", label: "Buying" },
  { value: "selling", label: "Selling" },
] as const;

function toRole(value: string): Role {
  return ROLES.find((role) => role === value) ?? "all";
}

export function SwapsContent() {
  const [roleParam, setRoleParam] = useQueryState(
    "role",
    parseAsStringLiteral(ROLES)
      .withDefault("all")
      .withOptions({ history: "replace", clearOnDefault: true }),
  );
  const role = toRole(roleParam);
  const active = useInfiniteQuery(mineSectionQuery(role, "active"));
  const closed = useInfiniteQuery(mineSectionQuery(role, "closed"));
  const activeItems = dedupe(active.data?.pages.flatMap((page) => page.items) ?? []);
  const closedItems = dedupe(closed.data?.pages.flatMap((page) => page.items) ?? []);
  const loading = (active.isPending && !active.isError) || (closed.isPending && !closed.isError);
  const empty =
    !loading &&
    activeItems.length === 0 &&
    closedItems.length === 0 &&
    !active.isError &&
    !closed.isError;

  return (
    <div className="relative isolate">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 hidden h-[122px] bg-(--wallet-backdrop) data-[active=true]:h-[230px] md:block"
        data-active={loading || activeItems.length > 0}
      />
      <div className="mx-auto w-full max-w-[1108px] px-[18px] pt-[11px] pb-7 md:pt-[36px]">
        <div className="flex items-center justify-between gap-1.5 md:text-(--wallet-nav)">
          <h1 className="text-[32px] leading-[1.17] font-bold tracking-[-0.045em] md:text-[43px]">
            My swaps
          </h1>
          {!empty || role !== "all" ? (
            <SortSelect
              label="Show"
              value={role}
              options={ROLE_OPTIONS}
              onValueChange={(next) => void setRoleParam(next === "all" ? null : toRole(next))}
              className="gap-2.5 px-[13px] text-[15px] md:border-(--wallet-edge) md:bg-(--wallet-headerbutton) md:text-(--wallet-nav)"
            />
          ) : null}
        </div>
        {loading ? (
          <div aria-busy className="mt-[17px] grid gap-3 md:mt-[26px] md:grid-cols-2 md:gap-[22px]">
            {[0, 1].map((slot) => (
              <Skeleton
                key={slot}
                className="h-[170px] rounded-[21px] md:h-[261px] md:rounded-[26px]"
              />
            ))}
          </div>
        ) : empty ? (
          <SwapsEmpty role={role} onShowAll={() => void setRoleParam(null)} />
        ) : (
          <div
            className={cn(
              "grid gap-6 md:gap-[35px]",
              activeItems.length ? "mt-[17px] md:mt-[26px]" : "mt-6 md:mt-[60px]",
            )}
          >
            <SwapSection active items={activeItems} query={active} />
            <SwapSection items={closedItems} query={closed} />
          </div>
        )}
      </div>
    </div>
  );
}

function dedupe(items: DealSummaryT[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function SwapsEmpty({ role, onShowAll }: { role: Role; onShowAll: () => void }) {
  const all = role === "all";
  const buying = role === "buying";
  const heading = all ? "No swaps yet" : buying ? "No purchases yet" : "No listings yet";
  const body = all
    ? "Your listings, transfers and payments will appear here."
    : buying
      ? "Tickets you buy will appear here."
      : "Tickets you list will appear here.";
  return (
    <section className="flex flex-col items-center justify-center gap-[26px] pt-[60px] text-center md:flex-row md:gap-[clamp(30px,6vw,86px)] md:pt-[168px] md:text-left">
      <WalletSpot />
      <div className="grid justify-items-center gap-6 md:w-[400px] md:justify-items-start md:gap-[26px]">
        <div className="grid gap-2.5 md:gap-3.5" aria-live="polite">
          <h2 className="text-[27px] leading-[1.16] font-bold tracking-[-0.04em] md:text-[38px]">
            {heading}
          </h2>
          <p className="text-pv-muted max-w-[320px] leading-[1.48] text-balance md:max-w-[400px] md:text-lg">
            {body}
          </p>
        </div>
        {all ? (
          <div className="grid w-full max-w-[270px] gap-2.5 md:max-w-[310px]">
            <Link to="/browse" className={buttonStyles()}>
              Browse tickets <ArrowRight aria-hidden className="size-[21px]" />
            </Link>
            <Link to="/create" className={buttonStyles("secondary")}>
              Sell a ticket <Plus aria-hidden className="size-[19px]" />
            </Link>
          </div>
        ) : (
          <Button variant="secondary" onClick={onShowAll}>
            Show all swaps
          </Button>
        )}
      </div>
    </section>
  );
}

type SectionQuery = UseInfiniteQueryResult<
  InfiniteData<{ items: DealSummaryT[]; nextCursor: string | null }>
>;

function ActiveList({ items }: { items: DealSummaryT[] }) {
  const now = useNow(30_000);
  return (
    <ul className="grid gap-[13px] md:grid-cols-2 md:gap-[22px]">
      {items.map((deal) => (
        <ActiveSwap key={deal.id} deal={deal} now={now} />
      ))}
    </ul>
  );
}

function SwapSection({
  active = false,
  items,
  query,
}: {
  active?: boolean;
  items: DealSummaryT[];
  query: SectionQuery;
}) {
  if (!items.length && !query.isError) return null;
  return (
    <section aria-busy={query.isFetching || undefined}>
      <h2
        className={
          active
            ? "sr-only"
            : "mb-[5px] text-[21px] leading-[1.17] font-bold tracking-[-0.045em] md:mb-2.5 md:text-[26px]"
        }
      >
        {active ? "Active swaps" : "Past swaps"}
      </h2>
      {active ? (
        <ActiveList items={items} />
      ) : (
        <ul>
          {items.map((deal) => (
            <PastSwap key={deal.id} deal={deal} />
          ))}
        </ul>
      )}
      {query.isError ? (
        <InlineError
          message={active ? "We couldn’t load active swaps." : "We couldn’t load past swaps."}
          onRetry={() =>
            void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
          }
        />
      ) : null}
      {query.hasNextPage && !query.isError ? (
        <div className="mt-3 flex justify-center">
          <Button
            busy={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
            variant="secondary"
          >
            Show more
          </Button>
        </div>
      ) : null}
    </section>
  );
}
