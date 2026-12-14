import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { openSqliteDatabase } from "../src/database/driver.js";
import { closeDb, setDbForTest, getDb } from "../src/database/client.js";
import { runMigrations } from "../src/database/migrate.js";
import { seedDatabase } from "../src/database/seed.js";
import { appendAuditEvent, verifyAuditChain } from "../src/services/governanceService.js";

describe("Hash-Chained Audit Integrity", () => {
  beforeEach(async () => {
    const db = openSqliteDatabase(":memory:");
    setDbForTest(db);
    await runMigrations(db);
    await seedDatabase(db);
  });

  afterEach(async () => {
    await closeDb();
  });

  it("verifies intact sequential audit logs", async () => {
    await appendAuditEvent({
      workspaceId: "ws_core_ops",
      actorType: "user",
      actorName: "Pritam Das",
      action: "test.check",
      resourceType: "agent",
      resourceId: "agt_planner",
      outcome: "allow",
    });
    const res = await verifyAuditChain("ws_core_ops");
    expect(res.valid).toBe(true);
    expect(res.checkedCount).toBeGreaterThanOrEqual(4);
  });

  it("detects tampering of audit payload", async () => {
    const db = getDb();
    await db.run(`UPDATE audit_logs SET action = 'tampered.action' WHERE seq = 1 AND workspace_id = 'ws_core_ops'`);
    const res = await verifyAuditChain("ws_core_ops");
    expect(res.valid).toBe(false);
    expect(res.brokenAtSeq).toBe(1);
  });

  it("serializes concurrent audit writes cleanly without seq collision", async () => {
    await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        appendAuditEvent({
          workspaceId: "ws_core_ops",
          actorType: "user",
          actorName: "Pritam Das",
          action: `concurrent.op.${idx}`,
          resourceType: "agent",
          resourceId: "agt_planner",
          outcome: "allow",
        }),
      ),
    );
    const res = await verifyAuditChain("ws_core_ops");
    expect(res.valid).toBe(true);
    expect(res.checkedCount).toBeGreaterThanOrEqual(13);
  });
});
