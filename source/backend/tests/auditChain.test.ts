import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { openDatabase } from "../src/database/driver.js";
import { closeDb, setDbForTest, getDb } from "../src/database/client.js";
import { runMigrations } from "../src/database/migrate.js";
import { seedDatabase } from "../src/database/seed.js";
import { appendAuditEvent, verifyAuditChain } from "../src/services/governanceService.js";

describe("Hash-Chained Audit Integrity", () => {
  beforeEach(() => {
    const db = openDatabase(":memory:");
    setDbForTest(db);
    runMigrations(db);
    seedDatabase(db);
  });

  afterEach(() => {
    closeDb();
  });

  it("verifies intact sequential audit logs", () => {
    appendAuditEvent({
      workspaceId: "ws_core_ops",
      actorType: "user",
      actorName: "Pritam Das",
      action: "test.check",
      resourceType: "agent",
      resourceId: "agt_planner",
      outcome: "allow",
    });
    const res = verifyAuditChain("ws_core_ops");
    expect(res.valid).toBe(true);
    expect(res.checkedCount).toBeGreaterThanOrEqual(4);
  });

  it("detects tampering of audit payload", () => {
    const db = getDb();
    db.prepare(`UPDATE audit_logs SET action = 'tampered.action' WHERE seq = 1 AND workspace_id = 'ws_core_ops'`).run();
    const res = verifyAuditChain("ws_core_ops");
    expect(res.valid).toBe(false);
    expect(res.brokenAtSeq).toBe(1);
  });
});
