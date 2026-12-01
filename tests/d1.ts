/// <reference types="node" />
// A stand-in for Cloudflare D1 in tests, built on Node's own SQLite
// (node:sqlite). It runs the site's real migrations and real SQL, so tests
// exercise the same queries production does. Only the parts of the D1 API the
// site uses are provided: prepare/bind/first/all/run and batch.

import { DatabaseSync } from "node:sqlite";

type Value = string | number | bigint | null | Uint8Array;

function toSqlite(value: unknown): Value {
  if (value === undefined) throw new TypeError("D1_TYPE_ERROR: undefined is not a supported bind value");
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return value as Value;
}

const plain = <T>(row: unknown): T => (row ? ({ ...(row as object) } as T) : (null as T));

class Statement {
  constructor(
    private readonly db: DatabaseSync,
    readonly sql: string,
    private readonly args: Value[] = [],
  ) {}

  bind(...args: unknown[]): Statement {
    return new Statement(this.db, this.sql, args.map(toSqlite));
  }

  async first<T>(column?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...this.args) as Record<string, unknown> | undefined;
    if (!row) return null;
    return column ? (row[column] as T) : plain<T>(row);
  }

  async all<T>(): Promise<{ results: T[]; success: true; meta: Record<string, number> }> {
    const rows = this.db.prepare(this.sql).all(...this.args).map((r: unknown) => plain<T>(r));
    return { results: rows, success: true, meta: {} };
  }

  async run(): Promise<{ success: true; meta: { changes: number; last_row_id: number } }> {
    return { success: true, meta: this.exec() };
  }

  exec(): { changes: number; last_row_id: number } {
    const info = this.db.prepare(this.sql).run(...this.args);
    return { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) };
  }
}

export class TestD1 {
  readonly db: DatabaseSync;

  constructor() {
    this.db = new DatabaseSync(":memory:");
    this.db.exec("PRAGMA foreign_keys = ON");
  }

  prepare(sql: string): Statement {
    return new Statement(this.db, sql);
  }

  /** All-or-nothing, like D1: any failure rolls the whole batch back. */
  async batch(statements: Statement[]): Promise<{ success: true; meta: { changes: number; last_row_id: number } }[]> {
    this.db.exec("BEGIN");
    try {
      const out = statements.map((s) => ({ success: true as const, meta: s.exec() }));
      this.db.exec("COMMIT");
      return out;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }
}
