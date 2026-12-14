// rehydrates the JSON-safe bigint encoding persisted in `sim_*` tables
/* oxlint-disable typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-parameters */
import { and, between, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import type { Db } from "../../../db";
import { runBatch, schema } from "../../../db";
import type { EscrowEvent, EscrowLog, Hex32, OnchainDeal } from "../adapter";
import { asHex32 } from "../brands";
import { emptyState } from "./escrow-machine";
import type { MachineState } from "./escrow-machine";

const CHAIN_ROW = "main";

/** Bigints cannot go through `JSON.stringify`, so they travel as `{ $bigint }` markers. */
export function toJsonSafe(value: unknown): unknown {
  if (typeof value === "bigint") return { $bigint: value.toString() };
  if (Array.isArray(value)) return value.map(toJsonSafe);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, toJsonSafe(entry)]));
}

export function fromJsonSafe<T>(value: unknown): T {
  if (Array.isArray(value)) return value.map(fromJsonSafe) as T;
  if (value === null || typeof value !== "object") return value as T;
  const record = value as Record<string, unknown>;
  if (typeof record.$bigint === "string") return BigInt(record.$bigint) as T;
  return Object.fromEntries(
    Object.entries(record).map(([key, entry]) => [key, fromJsonSafe(entry)]),
  ) as T;
}

export interface Snapshot {
  state: MachineState;
  blockNumber: number;
}

export async function loadSnapshot(db: Db): Promise<Snapshot> {
  const [chain, deals, balances, nullifiers] = await Promise.all([
    db.select().from(schema.simChain).where(eq(schema.simChain.id, CHAIN_ROW)),
    db.select().from(schema.simDeals),
    db.select().from(schema.simBalances),
    db.select().from(schema.simNullifiers),
  ]);
  const state = emptyState();
  for (const row of deals) {
    const deal = fromJsonSafe<OnchainDeal>(row.state);
    state.deals[row.onchainDealId] = deal;
    if (deal.fundedAt > 0) state.fundedDealBySeat[deal.seatHash] = asHex32(row.onchainDealId);
  }
  for (const row of balances) state.balances[row.address] = BigInt(row.units);
  for (const row of nullifiers) {
    if (row.kind === "listing_lock" && row.dealId)
      state.listingLockOf[row.nullifier] = asHex32(row.dealId);
    if (row.kind === "listing_burn") state.listingBurned[row.nullifier] = true;
    if (row.kind === "accept") state.acceptNullifierUsed[row.nullifier] = true;
  }
  return { state, blockNumber: chain[0]?.blockNumber ?? 0 };
}

export interface BlockWrite {
  before: MachineState;
  after: MachineState;
  blockNumber: number;
  txHash: Hex32;
  timestamp: number;
  events: EscrowEvent[];
}

function diffDeals(db: Db, write: BlockWrite): BatchItem<"sqlite">[] {
  const items: BatchItem<"sqlite">[] = [];
  for (const [id, deal] of Object.entries(write.after.deals)) {
    const encoded = toJsonSafe(deal) as Record<string, unknown>;
    if (JSON.stringify(encoded) === JSON.stringify(toJsonSafe(write.before.deals[id]))) continue;
    items.push(
      db
        .insert(schema.simDeals)
        .values({ onchainDealId: id, state: encoded })
        .onConflictDoUpdate({
          target: schema.simDeals.onchainDealId,
          set: { state: encoded, updatedAt: new Date() },
        }),
    );
  }
  return items;
}

function diffBalances(db: Db, write: BlockWrite): BatchItem<"sqlite">[] {
  const items: BatchItem<"sqlite">[] = [];
  for (const [address, units] of Object.entries(write.after.balances)) {
    if (write.before.balances[address] === units) continue;
    items.push(
      db
        .insert(schema.simBalances)
        .values({ address, units: units.toString() })
        .onConflictDoUpdate({
          target: schema.simBalances.address,
          set: { units: units.toString(), updatedAt: new Date() },
        }),
    );
  }
  return items;
}

function diffNullifiers(db: Db, write: BlockWrite): BatchItem<"sqlite">[] {
  const { before, after } = write;
  const items: BatchItem<"sqlite">[] = [];
  const insert = (
    nullifier: string,
    kind: "listing_lock" | "listing_burn" | "accept",
    dealId: string | null,
  ) =>
    db
      .insert(schema.simNullifiers)
      .values({ nullifier, kind, dealId })
      .onConflictDoUpdate({
        target: schema.simNullifiers.nullifier,
        set: { kind, dealId, updatedAt: new Date() },
      });
  for (const [nullifier, dealId] of Object.entries(after.listingLockOf))
    if (before.listingLockOf[nullifier] !== dealId)
      items.push(insert(nullifier, "listing_lock", dealId));
  for (const nullifier of Object.keys(before.listingLockOf))
    if (!(nullifier in after.listingLockOf))
      items.push(
        db
          .delete(schema.simNullifiers)
          .where(
            and(
              eq(schema.simNullifiers.nullifier, nullifier),
              eq(schema.simNullifiers.kind, "listing_lock"),
            ),
          ),
      );
  for (const nullifier of Object.keys(after.listingBurned))
    if (!before.listingBurned[nullifier]) items.push(insert(nullifier, "listing_burn", null));
  for (const nullifier of Object.keys(after.acceptNullifierUsed))
    if (!before.acceptNullifierUsed[nullifier]) items.push(insert(nullifier, "accept", null));
  return items;
}

/** Persists one block (state diff, chain head and logs) atomically through `db.batch`. */
export async function commitBlock(db: Db, write: BlockWrite): Promise<void> {
  const items: BatchItem<"sqlite">[] = [
    db
      .insert(schema.simChain)
      .values({ id: CHAIN_ROW, blockNumber: write.blockNumber })
      .onConflictDoUpdate({
        target: schema.simChain.id,
        set: { blockNumber: write.blockNumber, updatedAt: new Date() },
      }),
    ...diffDeals(db, write),
    ...diffBalances(db, write),
    ...diffNullifiers(db, write),
    ...write.events.map((event, logIndex) => {
      const { name, ...args } = event;
      return db.insert(schema.simLogs).values({
        blockNumber: write.blockNumber,
        logIndex,
        txHash: write.txHash,
        eventName: name,
        args: { ...(toJsonSafe(args) as Record<string, unknown>), $timestamp: write.timestamp },
      });
    }),
  ];
  await runBatch(db, items);
}

export async function readLogs(db: Db, fromBlock: number, toBlock: number): Promise<EscrowLog[]> {
  const rows = await db
    .select()
    .from(schema.simLogs)
    .where(between(schema.simLogs.blockNumber, fromBlock, toBlock))
    .orderBy(schema.simLogs.blockNumber, schema.simLogs.logIndex);
  const logs: EscrowLog[] = [];
  for (const row of rows) {
    const { $timestamp, ...args } = row.args;
    logs.push({
      ...fromJsonSafe<Record<string, unknown>>(args),
      name: row.eventName,
      txHash: asHex32(row.txHash),
      logIndex: row.logIndex,
      blockNumber: BigInt(row.blockNumber),
      blockTimestamp: Number($timestamp),
    } as EscrowLog);
  }
  return logs;
}

export async function readChainHead(db: Db): Promise<number> {
  const rows = await db.select().from(schema.simChain).where(eq(schema.simChain.id, CHAIN_ROW));
  return rows[0]?.blockNumber ?? 0;
}
