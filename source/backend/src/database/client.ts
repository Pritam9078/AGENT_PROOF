import { openDatabase, type Db } from "./driver.js";
export type { Db } from "./driver.js";
import { env } from "../config/env.js";

let _db: Db | null = null;

export function getDb(overridePath?: string): Db {
  if (!_db) {
    _db = openDatabase(overridePath ?? env.DATABASE_PATH);
  }
  return _db;
}

export function setDbForTest(db: Db): void {
  _db = db;
}

export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

export function inTransaction<T>(fn: (db: Db) => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const res = fn(db);
    db.exec("COMMIT");
    return res;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
