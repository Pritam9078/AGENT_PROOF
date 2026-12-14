import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const nodeRequire = createRequire(import.meta.url);

export interface Stmt {
  run(...params: unknown[]): { changes: number };
  get(...params: unknown[]): any;
  all(...params: unknown[]): any[];
}

export interface Db {
  prepare(sql: string): Stmt;
  exec(sql: string): void;
  close(): void;
}

export function openDatabase(filename: string): Db {
  if (filename !== ":memory:") {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  }
  const { DatabaseSync } = nodeRequire("node:sqlite") as { DatabaseSync: any };
  const raw = new DatabaseSync(filename);
  raw.exec("PRAGMA journal_mode = WAL");
  raw.exec("PRAGMA foreign_keys = ON");

  return {
    prepare(sql: string): Stmt {
      const st = raw.prepare(sql);
      const norm = (params: unknown[]) =>
        params.map((p) => {
          if (p === undefined) return null;
          if (typeof p === "boolean") return p ? 1 : 0;
          return p;
        });
      const plain = (row: any) => (row == null ? row : Object.assign({}, row));
      return {
        run: (...p: unknown[]) => {
          const r = st.run(...norm(p));
          return { changes: Number(r.changes ?? 0) };
        },
        get: (...p: unknown[]) => plain(st.get(...norm(p))),
        all: (...p: unknown[]) => (st.all(...norm(p)) as any[]).map(plain),
      };
    },
    exec: (sql: string) => raw.exec(sql),
    close: () => raw.close(),
  };
}
