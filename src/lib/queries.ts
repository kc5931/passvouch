import { persistQueryClient } from "@tanstack/query-persist-client-core";
import type { PersistedClient, Persister } from "@tanstack/query-persist-client-core";
import {
  infiniteQueryOptions,
  keepPreviousData,
  QueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { del, get, set } from "idb-keyval";
import { z } from "zod";

import { createPassVouchClient } from "~/orpc/client";
import type { PassVouchClient } from "~/orpc/client";
import type { procedureSchemas } from "~/shared/schemas";

type Input<K extends keyof typeof procedureSchemas> = z.input<
  (typeof procedureSchemas)[K]["input"]
>;

export type PublicListInput = Input<"dealsListPublic">;
export type MineListInput = Input<"dealsListMine">;

let client: PassVouchClient | null = null;

/** Browser-only RPC client. Server rendering never calls it, so no self-fetch happens in a Worker. */
export function api(): PassVouchClient {
  client ??= createPassVouchClient(window.location.origin);
  return client;
}

export const isBrowser = typeof document !== "undefined";

const Health = z.object({
  chainId: z.number(),
  demo: z.boolean(),
  emailPassword: z.boolean().default(false),
  timerProfile: z.enum(["standard", "demo"]),
  social: z.array(z.enum(["google", "apple"])).default([]),
});
export type HealthInfo = z.infer<typeof Health>;

export const PUBLIC_PREFIX = "public";

export const keys = {
  health: [PUBLIC_PREFIX, "health"] as const,
  publicList: (input: PublicListInput) => [PUBLIC_PREFIX, "deals", input] as const,
  persona: ["switch-persona"] as const,
  me: ["me"] as const,
  wallet: ["wallet"] as const,
  deal: (dealId: string) => ["deal", dealId] as const,
  mine: (input: MineListInput) => ["mine", input] as const,
  mineAll: ["mine"] as const,
};

export const healthQuery = queryOptions({
  queryKey: keys.health,
  queryFn: async ({ signal }): Promise<HealthInfo> => {
    const response = await fetch("/api/health", { signal, credentials: "same-origin" });
    return Health.parse(await response.json());
  },
  staleTime: 5 * 60_000,
});

export function publicDealsQuery(input: PublicListInput) {
  return queryOptions({
    queryKey: keys.publicList(input),
    queryFn: ({ signal }) => api().deals.listPublic(input, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 20_000,
    refetchOnMount: "always",
    refetchInterval: 20_000,
  });
}

export const meQuery = queryOptions({
  queryKey: keys.me,
  queryFn: ({ signal }) => api().auth.me({}, { signal }),
  staleTime: 60_000,
});

export function walletQuery(viewerId: string | null) {
  return queryOptions({
    queryKey: [...keys.wallet, viewerId] as const,
    queryFn: ({ signal }) => api().wallet.get({}, { signal }),
    enabled: viewerId !== null,
    staleTime: 15_000,
  });
}

export function dealQuery(dealId: string) {
  return queryOptions({
    queryKey: keys.deal(dealId),
    queryFn: ({ signal }) => api().deals.getById({ dealId }, { signal }),
    staleTime: 5_000,
    retry: false,
  });
}

export function mineQuery(input: MineListInput) {
  return queryOptions({
    queryKey: keys.mine(input),
    queryFn: ({ signal }) => api().deals.listMine(input, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    retry: false,
  });
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { gcTime: 24 * 60 * 60_000, refetchOnWindowFocus: true, retry: 1 },
    },
  });
}

const PERSIST_KEY = "pv-query-cache";

function idbPersister(): Persister {
  return {
    persistClient: (value: PersistedClient) => set(PERSIST_KEY, value),
    restoreClient: () => get<PersistedClient>(PERSIST_KEY),
    removeClient: () => del(PERSIST_KEY),
  };
}

/**
 * Persists only public listing projections to IndexedDB. Private deal views, balances and anything
 * built from an email never reach shared storage.
 */
export function persistPublicQueries(queryClient: QueryClient): void {
  void persistQueryClient({
    queryClient,
    persister: idbPersister(),
    maxAge: 24 * 60 * 60_000,
    buster: "pv-1",
    dehydrateOptions: {
      shouldDehydrateQuery: (query) =>
        query.queryKey[0] === PUBLIC_PREFIX &&
        query.queryKey[1] === "deals" &&
        query.state.status === "success",
    },
  });
}

/** Drops every user-scoped query. Called on sign-in, persona switch and sign-out. */
export function clearPrivateQueries(queryClient: QueryClient): void {
  void queryClient.resetQueries({
    predicate: (query) => query.queryKey[0] !== PUBLIC_PREFIX && query.queryKey[0] !== keys.me[0],
  });
}

type MineRole = NonNullable<MineListInput["role"]>;
type MineState = NonNullable<MineListInput["state"]>;

/**
 * Cursor-paged My Swaps section. Each section owns its own cursor and shares the `mine` key prefix
 * for invalidation.
 */
export function mineSectionQuery(role: MineRole, state: MineState) {
  return infiniteQueryOptions({
    queryKey: [...keys.mineAll, "section", role, state] as const,
    queryFn: ({ pageParam, signal }) =>
      api().deals.listMine(
        { role, state, limit: 20, ...(pageParam ? { cursor: pageParam } : {}) },
        { signal },
      ),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 10_000,
    retry: false,
  });
}
