import { useInfiniteQuery } from "@tanstack/react-query";
import type { InfiniteData, UseInfiniteQueryResult } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { parseAsStringLiteral, useQueryState } from "nuqs";

import { Board, SellInvite } from "~/components/layout/board";
import { EmptyNotice, RequireSession } from "~/components/layout/page";
import { ListingCard } from "~/components/ticket/cards";
import { Button, buttonStyles } from "~/components/ui/button";
import { PillGroup } from "~/components/ui/pills";
import { InlineError, Skeleton } from "~/components/ui/status";
import { mineSectionQuery } from "~/lib/queries";
import type { MineListInput } from "~/lib/queries";
import type { DealSummaryT } from "~/shared/schemas";

type Role = NonNullable<MineListInput["role"]>;

const ROLES = ["all", "buying", "selling"] as const;
const ROLE_OPTIONS = [
  { value: "all", label: "All" },
  { value: "buying", label: "Buying" },
  { value: "selling", label: "Selling" },
] as const;

export const Route = createFileRoute("/swaps")({
  validateSearch: (search: Record<string, unknown>): { role?: string } => ({
    ...(typeof search.role === "string" && { role: search.role }),
  }),
  head: () => ({ meta: [{ title: "My Swaps | PassVouch" }] }),
  component: SwapsPage,
});

function toRole(value: string): Role {
  return ROLES.find((role) => role === value) ?? "all";
}

function SwapsPage() {
  return (
    <RequireSession reason="Sign in to see the tickets you're buying and selling.">
      <SwapsContent />
    </RequireSession>
  );
}

function SwapsContent() {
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
    <Board
      title="My Swaps"
      description="Track purchases, transfers and payouts."
      rail={
        <>
          <SellInvite />
          <div className="flex flex-col gap-2">
            <h2 className="font-bold">Keep your email private</h2>
            <p className="text-pv-note text-pv-muted">
              Only share your swap link with a buyer. Never send them your receipt.
            </p>
          </div>
        </>
      }
    >
      <PillGroup
        variant="segmented"
        className="self-start"
        label="Show"
        onValueChange={(next) => void setRoleParam(next === "all" ? null : toRole(next))}
        options={ROLE_OPTIONS}
        value={role}
      />
      {loading ? <SwapsSkeleton /> : null}
      {empty ? <SwapsEmpty role={role} onShowAll={() => void setRoleParam(null)} /> : null}
      {!loading && !empty ? (
        <>
          <SwapSection heading="Active" query={active} items={activeItems} />
          <SwapSection heading="Past" query={closed} items={closedItems} />
        </>
      ) : null}
    </Board>
  );
}

function dedupe<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function SwapsSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      {[0, 1, 2].map((slot) => (
        <Skeleton key={slot} className="h-[96px] rounded-[18px]" />
      ))}
    </div>
  );
}

function SwapsEmpty({ role, onShowAll }: { role: Role; onShowAll: () => void }) {
  if (role !== "all")
    return (
      <EmptyNotice
        action={
          <Button onClick={onShowAll} variant="secondary">
            Show all swaps
          </Button>
        }
        body={
          role === "buying"
            ? "You haven't bought a ticket yet."
            : "You haven't listed a ticket yet."
        }
        title={role === "buying" ? "Nothing to buy yet" : "Nothing to sell yet"}
      />
    );
  return (
    <EmptyNotice
      action={
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link className={buttonStyles("primary")} to="/create">
            Sell a ticket
          </Link>
          <Link className={buttonStyles("secondary")} to="/browse">
            Browse open swaps
          </Link>
        </div>
      }
      body="Tickets you buy or sell show up here."
      title="No swaps yet"
    />
  );
}

type SectionQuery = UseInfiniteQueryResult<
  InfiniteData<{ items: DealSummaryT[]; nextCursor: string | null }>
>;

function SwapSection({
  heading,
  items,
  query,
}: {
  heading: string;
  items: DealSummaryT[];
  query: SectionQuery;
}) {
  if (items.length === 0 && !query.isError) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-[24px] font-extrabold tracking-[-0.045em]">{heading}</h2>
      <ul className="border-pv-line flex flex-col border-t">
        {items.map((deal) => (
          <ListingCard mine key={deal.id} deal={deal} />
        ))}
      </ul>
      {query.isError ? (
        <InlineError
          message="We couldn't load these swaps."
          onRetry={() => void query.fetchNextPage()}
        />
      ) : null}
      {query.hasNextPage && !query.isError ? (
        <Button
          busy={query.isFetchingNextPage}
          className="self-center"
          onClick={() => void query.fetchNextPage()}
          variant="secondary"
        >
          Show more
        </Button>
      ) : null}
    </section>
  );
}
