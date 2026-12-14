import { describe, it, expect } from "vitest";
import { toPostgresPlaceholders } from "../src/database/driver.js";

describe("Database Adapter (SQLite -> Postgres Placeholder Translation)", () => {
  it("converts positional ? placeholders sequentially to $1, $2, ...", () => {
    const sql = `SELECT * FROM agents WHERE workspace_id = ? AND status = ? ORDER BY created_at DESC`;
    expect(toPostgresPlaceholders(sql)).toBe(
      `SELECT * FROM agents WHERE workspace_id = $1 AND status = $2 ORDER BY created_at DESC`,
    );
  });

  it("ignores ? inside single-quoted string literals", () => {
    const sql = `INSERT INTO logs (id, msg, lvl) VALUES (?, 'What happened? Check ''this?''', ?)`;
    expect(toPostgresPlaceholders(sql)).toBe(
      `INSERT INTO logs (id, msg, lvl) VALUES ($1, 'What happened? Check ''this?''', $2)`,
    );
  });
});
