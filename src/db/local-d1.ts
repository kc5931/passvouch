// adapts `node:sqlite` rows to the structural `D1Database` interface
/* oxlint-disable typescript/no-unsafe-type-assertion */
import { DatabaseSync } from "node:sqlite";
import type { SQLInputValue, StatementSync } from "node:sqlite";

/**
 * Node-only D1 stand-in backed by `node:sqlite`, for Vitest and local scripts. Never import it from
 * Worker code: `workerd` has no `node:sqlite`.
 */

type BindValue = SQLInputValue | undefined | boolean;

interface D1Meta {
  duration: number;
  changes: number;
  last_row_id: number;
  rows_read: number;
  rows_written: number;
  changed_db: boolean;
  size_after: number;
}

interface D1Result<T = Record<string, unknown>> {
  success: true;
  results: T[];
  meta: D1Meta;
}

function normalize(value: BindValue): SQLInputValue {
  if (value === undefined) return null;
  if (typeof value === "boolean") return value ? 1n : 0n;
  if (typeof value === "number" && Number.isSafeInteger(value)) return BigInt(value);
  return value;
}

function meta(changes: number, lastRowId: number): D1Meta {
  return {
    duration: 0,
    changes,
    last_row_id: lastRowId,
    rows_read: 0,
    rows_written: changes,
    changed_db: changes > 0,
    size_after: 0,
  };
}

class LocalD1PreparedStatement {
  constructor(
    private readonly database: DatabaseSync,
    readonly source: string,
    private readonly params: readonly BindValue[] = [],
  ) {}

  bind(...values: BindValue[]): LocalD1PreparedStatement {
    return new LocalD1PreparedStatement(this.database, this.source, values);
  }

  private statement(): StatementSync {
    return this.database.prepare(this.source);
  }

  private args(): SQLInputValue[] {
    return this.params.map(normalize);
  }

  /** Executes synchronously; used directly by `batch` so a batch stays atomic. */
  execute(): D1Result {
    const statement = this.statement();
    const args = this.args();
    if (statement.columns().length > 0) {
      const results = statement.all(...args) as Record<string, unknown>[];
      return { success: true, results, meta: meta(0, 0) };
    }
    const outcome = statement.run(...args);
    return {
      success: true,
      results: [],
      meta: meta(Number(outcome.changes), Number(outcome.lastInsertRowid)),
    };
  }

  async run(): Promise<D1Result> {
    return this.execute();
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.execute() as unknown as D1Result<T>;
  }

  async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]> {
    const statement = this.statement();
    statement.setReturnArrays(true);
    const rows = statement.all(...this.args()) as unknown as unknown[][];
    if (!options?.columnNames) return rows as T[];
    return [statement.columns().map((column) => column.name), ...rows] as T[];
  }

  async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
    const row = (this.statement().get(...this.args()) ?? null) as Record<string, unknown> | null;
    if (row === null) return null;
    return (column === undefined ? row : (row[column] ?? null)) as T | null;
  }
}

export class LocalD1Database {
  readonly database: DatabaseSync;

  constructor(path = ":memory:") {
    this.database = new DatabaseSync(path);
    this.database.exec("PRAGMA foreign_keys = ON");
  }

  prepare(source: string): LocalD1PreparedStatement {
    return new LocalD1PreparedStatement(this.database, source);
  }

  async exec(source: string): Promise<{ count: number; duration: number }> {
    this.database.exec(source);
    return { count: 1, duration: 0 };
  }

  async batch(statements: LocalD1PreparedStatement[]): Promise<D1Result[]> {
    this.database.exec("BEGIN");
    try {
      const results = statements.map((statement) => statement.execute());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  close(): void {
    this.database.close();
  }

  asD1(): D1Database {
    return this as unknown as D1Database;
  }
}
