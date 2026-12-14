import { useHotkey } from "@tanstack/react-hotkeys";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useEffect, useRef, useState } from "react";

import { Board, BuyerGuide, SellInvite } from "~/components/layout/board";
import { EmptyNotice } from "~/components/layout/page";
import { ListingCard } from "~/components/ticket/cards";
import { Button, buttonStyles } from "~/components/ui/button";
import { PillGroup } from "~/components/ui/pills";
import { SortSelect } from "~/components/ui/select";
import { InlineError, LiveStatus, Skeleton } from "~/components/ui/status";
import { useDemoMode } from "~/lib/auth";
import { pluralize } from "~/lib/format";
import { isBrowser, publicDealsQuery } from "~/lib/queries";
import type { PublicListInput } from "~/lib/queries";
import type { DealSummaryT } from "~/shared/schemas";

const PROVIDERS = ["all", "ticketmaster", "axs", "demo"] as const;
const SORTS = ["newest", "price_asc", "price_desc"] as const;
const MAX_QUERY = 120;
const SEARCH_DELAY_MS = 250;

const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "price_asc", label: "Price low to high" },
  { value: "price_desc", label: "Price high to low" },
] as const;

function toProvider(value: string): (typeof PROVIDERS)[number] | null {
  return PROVIDERS.find((provider) => provider === value) ?? null;
}

const searchParsers = {
  q: parseAsString.withDefault(""),
  provider: parseAsStringLiteral(PROVIDERS).withDefault("all"),
  sort: parseAsStringLiteral(SORTS).withDefault("newest"),
};

export const Route = createFileRoute("/browse")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { q?: string; provider?: string; sort?: string } => ({
    ...(typeof search.q === "string" && { q: search.q }),
    ...(typeof search.provider === "string" && { provider: search.provider }),
    ...(typeof search.sort === "string" && { sort: search.sort }),
  }),
  head: () => ({ meta: [{ title: "Open Swaps | PassVouch" }] }),
  loader: ({ context }) => {
    if (isBrowser)
      void context.queryClient.prefetchQuery(
        publicDealsQuery({ provider: "all", sort: "newest", limit: 24 }),
      );
  },
  component: BrowsePage,
});

function BrowsePage() {
  const demo = useDemoMode();
  const [params, setParams] = useQueryStates(searchParsers, {
    history: "replace",
    clearOnDefault: true,
  });
  const query = params.q.trim().slice(0, MAX_QUERY);
  const provider = params.provider === "demo" && !demo ? "all" : params.provider;
  const input: PublicListInput = {
    query: query || undefined,
    provider,
    sort: params.sort,
    limit: 24,
  };
  const feed = useQuery(publicDealsQuery(input));
  const searchRef = useRef<HTMLInputElement>(null);
  const filtered = query !== "" || provider !== "all";
  const items = (feed.data?.items ?? []).filter((deal) => deal.isPublic && deal.status === "open");

  useHotkey("/", () => searchRef.current?.focus());

  function clearFilters() {
    void setParams({ q: null, provider: null, sort: null });
    searchRef.current?.focus();
  }

  const providerOptions = [
    { value: "all", label: "All" },
    { value: "ticketmaster", label: "Ticketmaster" },
    { value: "axs", label: "AXS" },
    ...(demo ? [{ value: "demo", label: "Demo" }] : []),
  ] as const;

  return (
    <Board
      title="Open Swaps"
      description="Verified single-seat listings with zero buyer fees"
      rail={
        <>
          <BuyerGuide />
          <SellInvite />
        </>
      }
    >
      <SearchField
        inputRef={searchRef}
        onCommit={(value) => void setParams({ q: value || null })}
        value={params.q}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillGroup
          variant="segmented"
          label="Provider"
          onValueChange={(next) =>
            void setParams({ provider: next === "all" ? null : toProvider(next) })
          }
          options={providerOptions}
          value={provider}
        />
        <SortSelect
          label="Sort"
          onValueChange={(next) => void setParams({ sort: next === "newest" ? null : next })}
          options={SORT_OPTIONS}
          value={params.sort}
        />
      </div>
      <LiveStatus>
        {feed.isSuccess && !feed.isPlaceholderData ? pluralize(items.length, "open swap") : ""}
      </LiveStatus>
      <Results
        failed={feed.isError && !feed.data}
        filtered={filtered}
        items={items}
        loading={feed.isPending}
        onClear={clearFilters}
        onRetry={() => void feed.refetch()}
        refreshing={feed.isFetching}
      />
    </Board>
  );
}

function SearchField({
  value,
  onCommit,
  inputRef,
}: {
  value: string;
  onCommit: (value: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [draft, setDraft] = useState(value);
  const lastCommitted = useRef(value);

  useEffect(() => {
    if (value === lastCommitted.current) return;
    lastCommitted.current = value;
    setDraft(value);
  }, [value]);

  useEffect(() => {
    if (draft === lastCommitted.current) return undefined;
    const timer = setTimeout(() => {
      lastCommitted.current = draft;
      onCommit(draft);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, onCommit]);

  return (
    <div className="relative flex items-center">
      <Search aria-hidden className="text-pv-muted pointer-events-none absolute start-5 size-5" />
      <input
        ref={inputRef}
        aria-label="Search by event or venue"
        autoComplete="off"
        className="pv-focus rounded-pv-control border-pv-edge bg-pv-white text-pv-ink placeholder:text-pv-muted h-[54px] w-full border-[1.5px] ps-13 pe-14 text-[16px] font-medium tracking-[-0.02em] outline-none"
        enterKeyHint="search"
        maxLength={MAX_QUERY}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="Search events or venues"
        type="search"
        value={draft}
      />
      {draft ? (
        <button
          aria-label="Clear search"
          className="pv-focus pv-hit rounded-pv-control text-pv-muted hover:text-pv-ink absolute end-2 grid size-9 place-items-center"
          onClick={() => {
            setDraft("");
            inputRef.current?.focus();
          }}
          type="button"
        >
          <X aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

interface ResultsProps {
  items: DealSummaryT[];
  loading: boolean;
  failed: boolean;
  filtered: boolean;
  refreshing: boolean;
  onClear: () => void;
  onRetry: () => void;
}

function Results({ items, loading, failed, filtered, refreshing, onClear, onRetry }: ResultsProps) {
  if (loading)
    return (
      <div aria-busy className="grid gap-5">
        {[0, 1, 2].map((slot) => (
          <Skeleton key={slot} className="rounded-pv-pass h-28" />
        ))}
      </div>
    );
  if (failed)
    return (
      <InlineError
        message="We couldn't load open swaps. Your filters are saved."
        onRetry={onRetry}
      />
    );
  if (items.length === 0 && filtered)
    return (
      <EmptyNotice
        action={
          <Button onClick={onClear} variant="secondary">
            Clear filters
          </Button>
        }
        body="Try a different event, venue or provider."
        title="No swaps match"
      />
    );
  if (items.length === 0)
    return (
      <EmptyNotice
        action={
          <Link className={buttonStyles("primary")} to="/create">
            Sell a ticket
          </Link>
        }
        body="Listings that sellers choose to share appear here."
        title="No open swaps yet"
      />
    );
  return (
    <ul
      aria-busy={refreshing || undefined}
      className="transition-opacity duration-150 aria-busy:opacity-70 motion-reduce:transition-none"
    >
      {items.map((deal) => (
        <ListingCard deal={deal} featured={items.length === 1} key={deal.id} />
      ))}
    </ul>
  );
}
