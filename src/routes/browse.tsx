import { useHotkey } from "@tanstack/react-hotkeys";
import { createFileRoute } from "@tanstack/react-router";
import { Info, Search, X } from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useEffect, useRef, useState } from "react";

import { HelpButton } from "~/components/home/help";
import { BrowseResults } from "~/components/ticket/browse-results";
import { PillGroup } from "~/components/ui/pills";
import { SortSelect } from "~/components/ui/select";
import { useDemoMode } from "~/lib/auth";
import { isBrowser, publicDealsQuery } from "~/lib/queries";
import { cn } from "~/lib/utils";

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
  head: () => ({ meta: [{ title: "Browse | PassVouch" }] }),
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
  const searchRef = useRef<HTMLInputElement>(null);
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
    <div className="relative isolate">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 hidden h-[139px] bg-(--wallet-backdrop) md:block"
      />
      <div className="@container mx-auto max-w-[1108px] px-[18px] pt-[9px] pb-7 md:pt-[30px]">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-[11px] md:grid-cols-[minmax(0,1fr)_min(36%,366px)_auto] md:gap-x-4 md:gap-y-[23px]">
          <h1 className="text-[32px] leading-[40px] font-bold tracking-[-0.045em] md:text-[42px] md:leading-[52px] md:text-(--wallet-nav)">
            Browse
          </h1>
          <HelpButton
            topic="how"
            className="pv-hit relative hidden items-center gap-2 font-semibold text-(--wallet-nav) hover:underline md:col-span-2 md:flex md:justify-self-end"
          >
            <Info aria-hidden className="size-[18px]" />
            How buying works
          </HelpButton>
          <SearchField
            inputRef={searchRef}
            value={params.q}
            onCommit={(value) => void setParams({ q: value || null })}
          />
          <PillGroup
            label="Provider"
            variant="segmented"
            className={cn(
              "col-span-full md:col-span-1 md:min-h-[52px] md:p-[5px]",
              !demo && "[&>[role=radio]]:flex-1 [&>[role=radio]:nth-of-type(2)]:flex-[2.6]",
            )}
            options={providerOptions}
            value={provider}
            onValueChange={(next) =>
              void setParams({ provider: next === "all" ? null : toProvider(next) })
            }
          />
          <SortSelect
            label="Sort"
            onValueChange={(next) => void setParams({ sort: next === "newest" ? null : next })}
            options={SORT_OPTIONS}
            value={params.sort}
            className="col-start-2 row-start-1 justify-self-end md:col-start-3 md:row-start-2 md:min-h-[52px] md:gap-2.5 md:rounded-xl md:px-[19px] md:text-base"
          />
        </div>
        <BrowseResults
          demo={demo}
          provider={provider}
          sort={params.sort}
          query={query}
          onClear={clearFilters}
          onBroaden={() => void setParams({ provider: null })}
        />
      </div>
    </div>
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
    <div className="@container/find relative col-span-full mt-[3px] flex items-center md:col-span-1 md:mt-0">
      <Search
        aria-hidden
        className="text-pv-muted pointer-events-none absolute start-4 size-[19px]"
      />
      <input
        ref={inputRef}
        aria-label="Search events, venues or sections"
        aria-keyshortcuts="/"
        autoComplete="off"
        className="pv-focus border-pv-line bg-pv-white text-pv-ink placeholder:text-pv-muted h-[50px] w-full rounded-[14px] border ps-[45px] pe-3 text-[16px] tracking-[-0.02em] shadow-[0_2px_6px_#0000000a] outline-none not-placeholder-shown:pe-12 not-placeholder-shown:font-semibold placeholder:font-medium md:h-[52px] @max-[305px]/find:placeholder:text-transparent md:@min-[355px]/find:pe-12 [&::-webkit-search-cancel-button]:hidden"
        enterKeyHint="search"
        maxLength={MAX_QUERY}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="Search events, venues or sections"
        type="search"
        value={draft}
      />
      {!draft ? (
        <span
          aria-hidden
          className="text-pv-muted pointer-events-none absolute start-[45px] text-base font-medium @min-[305px]/find:hidden"
        >
          Event, venue or section
        </span>
      ) : null}
      {draft ? (
        <button
          aria-label="Clear search"
          className="pv-focus pv-press pv-hit absolute end-[7px] grid size-9 place-items-center rounded-lg hover:bg-(--app-soft)"
          onClick={() => {
            setDraft("");
            inputRef.current?.focus();
          }}
          type="button"
        >
          <X aria-hidden className="size-[17px]" />
        </button>
      ) : (
        <kbd
          aria-hidden
          className="border-pv-line text-pv-muted pointer-events-none absolute end-4 hidden rounded-md border px-2 font-sans text-sm md:@min-[355px]/find:block"
        >
          /
        </kbd>
      )}
    </div>
  );
}
