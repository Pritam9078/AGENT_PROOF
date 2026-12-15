import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

const nodeRequire = createRequire(import.meta.url);

export interface Db {
  readonly kind: "sqlite" | "postgres";
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  get<T = any>(sql: string, params?: unknown[]): Promise<T | undefined>;
  all<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

/**
 * Converts SQLite-style `?` positional parameters to PostgreSQL `$1, $2, ...`
 * while safely ignoring `?` characters inside single-quoted SQL string literals.
 */
export function toPostgresPlaceholders(sql: string): string {
  let out = "";
  let idx = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === "?" && !inSingleQuote) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function normalizeParams(params: unknown[] = []): unknown[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === "boolean") return p ? 1 : 0;
    return p;
  });
}

export function openSqliteDatabase(filename: string): Db {
  if (filename !== ":memory:") {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  }
  const { DatabaseSync } = nodeRequire("node:sqlite") as { DatabaseSync: any };
  const raw = new DatabaseSync(filename);
  raw.exec("PRAGMA journal_mode = WAL");
  raw.exec("PRAGMA foreign_keys = ON");

  const plain = (row: any) => (row == null ? undefined : Object.assign({}, row));

  return {
    kind: "sqlite",
    async run(sql: string, params: unknown[] = []) {
      const r = raw.prepare(sql).run(...normalizeParams(params));
      return { changes: Number(r.changes ?? 0) };
    },
    async get<T = any>(sql: string, params: unknown[] = []) {
      return plain(raw.prepare(sql).get(...normalizeParams(params))) as T | undefined;
    },
    async all<T = any>(sql: string, params: unknown[] = []) {
      return (raw.prepare(sql).all(...normalizeParams(params)) as any[]).map((r) => Object.assign({}, r)) as T[];
    },
    async exec(sql: string) {
      raw.exec(sql);
    },
    async close() {
      raw.close();
    },
  };
}

export function openPostgresDatabase(connectionString: string): Db {
  const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);
  const pool = new Pool({
    connectionString,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
    max: 10,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
  });

  return {
    kind: "postgres",
    async run(sql: string, params: unknown[] = []) {
      const res = await pool.query(toPostgresPlaceholders(sql), normalizeParams(params));
      return { changes: Number(res.rowCount ?? 0) };
    },
    async get<T = any>(sql: string, params: unknown[] = []) {
      const res = await pool.query(toPostgresPlaceholders(sql), normalizeParams(params));
      return (res.rows[0] as T | undefined) ?? undefined;
    },
    async all<T = any>(sql: string, params: unknown[] = []) {
      const res = await pool.query(toPostgresPlaceholders(sql), normalizeParams(params));
      return res.rows as T[];
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
    async close() {
      await pool.end();
    },
  };
}
