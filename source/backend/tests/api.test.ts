import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { openSqliteDatabase } from "../src/database/driver.js";
import { closeDb, setDbForTest } from "../src/database/client.js";
import { runMigrations } from "../src/database/migrate.js";
import { seedDatabase } from "../src/database/seed.js";
import { buildApp } from "../src/app.js";

describe("AgentProof Control Tower API Integration", () => {
  beforeEach(async () => {
    const db = openSqliteDatabase(":memory:");
    setDbForTest(db);
    await runMigrations(db);
    await seedDatabase(db);
  });

  afterEach(async () => {
    await closeDb();
  });

  it("returns overview KPIs, agents, and analytics", async () => {
    const app = await buildApp({ logger: false });
    const ov = await app.inject({ method: "GET", url: "/api/v1/overview" });
    expect(ov.statusCode).toBe(200);
    const body = ov.json();
    expect(body.kpis.totalAgents).toBeGreaterThanOrEqual(5);
    expect(body.kpis.pendingApprovals).toBe(1);

    const an = await app.inject({ method: "GET", url: "/api/v1/analytics" });
    expect(an.statusCode).toBe(200);
    expect(an.json().agentPerformance.length).toBeGreaterThanOrEqual(5);
    await app.close();
  });

  it("executes workflow, pauses for HITL, and resumes upon human approval", async () => {
    const app = await buildApp({ logger: false });
    const execRes = await app.inject({
      method: "POST",
      url: "/api/v1/workflows/wf_incident_triage/execute",
      payload: { inputSummary: "Automated integration test triage" },
    });
    expect(execRes.statusCode).toBe(201);
    const run = execRes.json();
    expect(run.status).toBe("awaiting_approval");
    expect(run.messages.length).toBeGreaterThanOrEqual(3);

    const appRes = await app.inject({ method: "GET", url: "/api/v1/approvals?status=pending" });
    const pending = appRes.json().items;
    const target = pending.find((a: any) => a.run_id === run.id);
    expect(target).toBeTruthy();

    const decRes = await app.inject({
      method: "POST",
      url: `/api/v1/approvals/${target.id}/decide`,
      headers: { "x-operator-role": "approver", "x-operator-name": "Marcus Chen" },
      payload: { decision: "approved", reviewerNotes: "Safe patch verified" },
    });
    expect(decRes.statusCode).toBe(200);

    const updatedRun = await app.inject({ method: "GET", url: `/api/v1/workflow-runs/${run.id}` });
    expect(updatedRun.json().status).toBe("completed");
    await app.close();
  });

  it("enforces RBAC capability restrictions for auditors", async () => {
    const app = await buildApp({ logger: false });
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/agents/agt_planner/lifecycle",
      headers: { "x-operator-role": "auditor" },
      payload: { action: "pause" },
    });
    expect(res.statusCode).toBe(403);
    await app.close();
  });

  it("retries failed workflow run successfully", async () => {
    const app = await buildApp({ logger: false });
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/workflow-runs/run_seed_02/retry",
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("completed");
    await app.close();
  });
});
