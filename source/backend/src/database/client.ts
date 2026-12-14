import { openPostgresDatabase, openSqliteDatabase, type Db } from "./driver.js";
export type { Db } from "./driver.js";
import { env } from "../config/env.js";

let _db: Db | null = null;

export function getDb(overridePath?: string): Db {
  if (!_db) {
    if (!overridePath && env.DATABASE_URL) {
      _db = openPostgresDatabase(env.DATABASE_URL);
    } else {
      _db = openSqliteDatabase(overridePath ?? env.DATABASE_PATH);
    }
  }
  return _db;
}

export function setDbForTest(db: Db): void {
  _db = db;
}

export async function closeDb(): Promise<void> {
  if (_db) {
    await _db.close();
    _db = null;
  }
}
