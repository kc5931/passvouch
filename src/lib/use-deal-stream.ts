import { useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { keys, PUBLIC_PREFIX } from "~/lib/queries";
import { DealView, TERMINAL_EVENT_TYPES } from "~/shared/schemas";
import type { DealEventType, DealViewT } from "~/shared/schemas";

export interface DealStreamState {
  /** `true` while the connection dropped and the browser is retrying. */
  reconnecting: boolean;
  /** Set after the server ended access to this deal. */
  closed: "NOT_FOUND" | "FORBIDDEN" | null;
}

export function applyDealView(queryClient: QueryClient, dealId: string, incoming: unknown): void {
  const parsed = DealView.safeParse(incoming);
  if (!parsed.success) return;
  queryClient.setQueryData<DealViewT>(keys.deal(dealId), (previous) =>
    previous && previous.cursor > parsed.data.cursor ? previous : parsed.data,
  );
}

export function refreshRelated(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: keys.mineAll });
  void queryClient.invalidateQueries({ queryKey: keys.wallet });
  void queryClient.invalidateQueries({ queryKey: [PUBLIC_PREFIX, "deals"] });
}

function parse(event: Event): unknown {
  if (!(event instanceof MessageEvent) || typeof event.data !== "string") return null;
  try {
    return JSON.parse(event.data);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTerminalType(type: unknown): boolean {
  return TERMINAL_EVENT_TYPES.some((terminal: DealEventType) => terminal === type);
}

/**
 * Keeps the cached deal in step with the live stream. Snapshots and events carry a full deal view,
 * so a view is applied atomically and `data.event.seq` drops replays. Never used to authorize an
 * action.
 */
export function useDealStream(dealId: string, enabled = true): DealStreamState {
  const queryClient = useQueryClient();
  const [state, setState] = useState<DealStreamState>({ reconnecting: false, closed: null });

  useEffect(() => {
    if (!enabled) return undefined;
    let lastSeq = 0;
    const source = new EventSource(`/api/deals/${dealId}/stream`, { withCredentials: true });

    source.addEventListener("open", () =>
      setState((previous) => ({ ...previous, reconnecting: false })),
    );
    source.addEventListener("error", () => {
      if (source.readyState !== EventSource.CLOSED)
        setState((previous) => ({ ...previous, reconnecting: true }));
    });
    source.addEventListener("snapshot", (event) => {
      const data = parse(event);
      if (isRecord(data)) applyDealView(queryClient, dealId, data.deal);
    });
    source.addEventListener("deal_event", (event) => {
      const data = parse(event);
      if (!isRecord(data) || !isRecord(data.event)) return;
      const seq = typeof data.event.seq === "number" ? data.event.seq : 0;
      if (seq <= lastSeq) return;
      lastSeq = seq;
      applyDealView(queryClient, dealId, data.deal);
      if (isTerminalType(data.event.type)) refreshRelated(queryClient);
    });
    source.addEventListener("stream_error", (event) => {
      const data = parse(event);
      source.close();
      const code = isRecord(data) && data.code === "FORBIDDEN" ? "FORBIDDEN" : "NOT_FOUND";
      queryClient.removeQueries({ queryKey: keys.deal(dealId) });
      setState({ reconnecting: false, closed: code });
    });

    function onVisible() {
      if (document.visibilityState === "visible")
        void queryClient.invalidateQueries({ queryKey: keys.deal(dealId) });
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      source.close();
    };
  }, [dealId, enabled, queryClient]);

  return state;
}
