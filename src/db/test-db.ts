import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { getDb } from "./index";
import type { Db } from "./index";
import { LocalD1Database } from "./local-d1";

const MIGRATIONS_DIR = join(import.meta.dirname, "../../drizzle");

/** Applies every `drizzle/*.sql` migration in file order to a local D1 stand-in. */
export function applyMigrations(local: LocalD1Database, directory = MIGRATIONS_DIR): void {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .toSorted();
  for (const file of files)
    for (const statement of readFileSync(join(directory, file), "utf8").split(
      "--> statement-breakpoint",
    ))
      if (statement.trim() !== "") local.database.exec(statement);
}

export interface TestDb {
  local: LocalD1Database;
  d1: D1Database;
  db: Db;
}

/** Fresh in-memory migrated database. */
export function createTestDb(): TestDb {
  const local = new LocalD1Database();
  applyMigrations(local);
  const d1 = local.asD1();
  return { local, d1, db: getDb(d1) };
}
