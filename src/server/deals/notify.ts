import type { PassVouchEnv } from "../env";

/** Tells the deal's stream that new `deal_events` rows exist. Writers call it after commit. */
export interface DealPublisher {
  publish(dealId: string, seq: number): Promise<void>;
}

/** Publishes the highest new `seq` of each deal in `applied`. */
export async function publishApplied(
  publisher: DealPublisher,
  applied: readonly { dealId: string; seq: number }[],
): Promise<void> {
  const latest = new Map<string, number>();
  for (const { dealId, seq } of applied) latest.set(dealId, Math.max(latest.get(dealId) ?? 0, seq));
  await Promise.all([...latest].map(([dealId, seq]) => publisher.publish(dealId, seq)));
}

export type SeqListener = (seq: number) => void;

export interface DealSubscriptions {
  subscribe(dealId: string, listener: SeqListener): () => void;
}

/** In-process fan-out for `vite dev` without a Durable Object binding and for Node tests. */
export class LocalDealNotifier implements DealPublisher, DealSubscriptions {
  private readonly target = new EventTarget();
  private readonly listeners = new Map<SeqListener, EventListener>();

  async publish(dealId: string, seq: number): Promise<void> {
    this.target.dispatchEvent(new CustomEvent(dealId, { detail: seq }));
  }

  subscribe(dealId: string, listener: SeqListener): () => void {
    const wrapped: EventListener = (event) => {
      if (event instanceof CustomEvent) listener(Number(event.detail));
    };
    this.listeners.set(listener, wrapped);
    this.target.addEventListener(dealId, wrapped);
    return () => {
      this.target.removeEventListener(dealId, wrapped);
      this.listeners.delete(listener);
    };
  }
}

let localNotifier: LocalDealNotifier | null = null;

export function getLocalNotifier(): LocalDealNotifier {
  localNotifier ??= new LocalDealNotifier();
  return localNotifier;
}

export const HUB_ORIGIN = "https://deal-hub.internal";

export function getDealHub(namespace: Pick<DurableObjectNamespace, "getByName">, dealId: string) {
  return namespace.getByName(dealId, { locationHint: "wnam" });
}

class DurableObjectPublisher implements DealPublisher {
  constructor(private readonly namespace: DurableObjectNamespace) {}

  async publish(dealId: string, seq: number): Promise<void> {
    const stub = getDealHub(this.namespace, dealId);
    await stub
      .fetch(`${HUB_ORIGIN}/publish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dealId, seq }),
      })
      .catch(() => undefined);
  }
}

/** `DEAL_HUB` when bound, else the local fan-out. Publishing never fails the caller. */
export function getDealPublisher(env: PassVouchEnv): DealPublisher {
  return env.DEAL_HUB ? new DurableObjectPublisher(env.DEAL_HUB) : getLocalNotifier();
}
