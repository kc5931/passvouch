import type { BatchItem } from "drizzle-orm/batch";
import { drizzle } from "drizzle-orm/d1";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import * as schema from "./schema";

export { schema };
export type Db = DrizzleD1Database<typeof schema>;

const instances = new WeakMap<object, Db>();

/** One Drizzle wrapper per D1 binding and isolate. */
export function getDb(binding: D1Database): Db {
  const cached = instances.get(binding);
  if (cached) return cached;
  const created = drizzle(binding, { schema });
  instances.set(binding, created);
  return created;
}

export function isUniqueViolation(error: unknown): boolean {
  const parts: string[] = [];
  for (let current: unknown = error; current instanceof Error; current = current.cause)
    parts.push(current.message);
  return /UNIQUE constraint failed/i.test(parts.join(" "));
}

function isNonEmpty<T>(items: T[]): items is [T, ...T[]] {
  return items.length > 0;
}

/** Runs the statements atomically through `db.batch`; an empty list is a no-op. */
export async function runBatch(db: Db, items: BatchItem<"sqlite">[]): Promise<void> {
  if (isNonEmpty(items)) await db.batch(items);
}
