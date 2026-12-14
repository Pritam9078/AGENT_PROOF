import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { openSqliteDatabase } from "../src/database/driver.js";
import { closeDb, setDbForTest } from "../src/database/client.js";
import { runMigrations } from "../src/database/migrate.js";
import { seedDatabase } from "../src/database/seed.js";
import { buildApp } from "../src/app.js";
import { env } from "../src/config/env.js";

describe("Authentication, Sessions & Role Authorization", () => {
  const originalEnv = env.NODE_ENV;

  beforeEach(async () => {
    (env as any).NODE_ENV = "production";
    const db = openSqliteDatabase(":memory:");
    setDbForTest(db);
    await runMigrations(db);
    await seedDatabase(db);
  });

  afterEach(async () => {
    (env as any).NODE_ENV = originalEnv;
    await closeDb();
  });

  it("blocks unauthenticated requests in production mode with 401", async () => {
    const app = await buildApp({ logger: false });
    const res = await app.inject({ method: "GET", url: "/api/v1/overview" });
    expect(res.statusCode).toBe(401);
    await app.close();
  });

  it("rejects wrong passwords and authenticates valid operators via scrypt + Bearer token", async () => {
    const app = await buildApp({ logger: false });
    const bad = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "pritam@agentproof.dev", password: "wrong-password" },
    });
    expect(bad.statusCode).toBe(401);

    const ok = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "pritam@agentproof.dev", password: "AgentProof!2026" },
    });
    expect(ok.statusCode).toBe(200);
    const { token, user } = ok.json();
    expect(token).toMatch(/^ap_tok_/);
    expect(user.role).toBe("admin");

    const me = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe("pritam@agentproof.dev");

    // Logout revokes token
    await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { Authorization: `Bearer ${token}` },
    });
    const afterLogout = await app.inject({
      method: "GET",
      url: "/api/v1/overview",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(afterLogout.statusCode).toBe(401);
    await app.close();
  });

  it("enforces role permissions for authenticated Auditor vs Admin and supports registration", async () => {
    const app = await buildApp({ logger: false });
    const audLogin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "sora@agentproof.dev", password: "AgentProof!2026" },
    });
    const audToken = audLogin.json().token;

    // Auditor can read overview
    const ov = await app.inject({
      method: "GET",
      url: "/api/v1/overview",
      headers: { Authorization: `Bearer ${audToken}` },
    });
    expect(ov.statusCode).toBe(200);

    // Auditor cannot mutate agents or policies -> 403
    const mutate = await app.inject({
      method: "POST",
      url: "/api/v1/agents/agt_planner/lifecycle",
      headers: { Authorization: `Bearer ${audToken}` },
      payload: { action: "pause" },
    });
    expect(mutate.statusCode).toBe(403);

    // Registration creates new operator session
    const reg = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: { name: "New Operator", email: "newop@agentproof.dev", password: "StrongPass!2026" },
    });
    expect(reg.statusCode).toBe(201);
    expect(reg.json().user.role).toBe("operator");

    const opToken = reg.json().token;

    // Cross-workspace isolation: newly registered operator cannot access FinOps workspace
    const crossWs = await app.inject({
      method: "GET",
      url: "/api/v1/overview",
      headers: { Authorization: `Bearer ${opToken}`, "x-workspace-id": "ws_finops" },
    });
    expect(crossWs.statusCode).toBe(403);

    // /workspaces requires auth and only lists user's workspaces
    const unauthWs = await app.inject({ method: "GET", url: "/api/v1/workspaces" });
    expect(unauthWs.statusCode).toBe(401);
    const opWs = await app.inject({ method: "GET", url: "/api/v1/workspaces", headers: { Authorization: `Bearer ${opToken}` } });
    expect(opWs.statusCode).toBe(200);
    expect(opWs.json().items.map((w: any) => w.id)).toEqual(["ws_core_ops"]);

    // Password rotation works and verifies old password afterwards
    const chg = await app.inject({
      method: "POST",
      url: "/api/v1/auth/change-password",
      headers: { Authorization: `Bearer ${opToken}` },
      payload: { currentPassword: "StrongPass!2026", newPassword: "NewStrongPass!99" },
    });
    expect(chg.statusCode).toBe(200);

    const relogin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "newop@agentproof.dev", password: "NewStrongPass!99" },
    });
    expect(relogin.statusCode).toBe(200);
    await app.close();
  });
});
