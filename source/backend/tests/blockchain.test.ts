import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { openSqliteDatabase } from "../src/database/driver.js";
import { buildApp } from "../src/app.js";
import { closeDb, setDbForTest } from "../src/database/client.js";
import { runMigrations } from "../src/database/migrate.js";
import { seedDatabase } from "../src/database/seed.js";
import { MemoryBlockchainAdapter, resetBlockchainAdapter } from "../src/integrations/blockchain/index.js";
import { keccak256, toHex } from "viem";

describe("EVM Blockchain Anchoring & ProofRegistry Adapter", () => {
  beforeEach(async () => {
    resetBlockchainAdapter();
    const db = openSqliteDatabase(":memory:");
    setDbForTest(db);
    await runMigrations(db);
    await seedDatabase(db);
  });

  afterEach(async () => {
    await closeDb();
  });

  it("prevents duplicate proof overwrites and anchors agent commitments deterministically", async () => {
    const adapter = new MemoryBlockchainAdapter("31337");
    const commit = keccak256(toHex("proof:v1"));
    const subject = keccak256(toHex("ws_core_ops"));
    const pqc = keccak256(toHex("sha3:head"));

    const receipt = await adapter.anchorProof({ commitment: commit, subjectCommitment: subject, pqcDigestCommitment: pqc });
    expect(receipt.simulated).to.equal(true);
    expect(receipt.blockNumber).toBeGreaterThan(1000);

    const check = await adapter.verifyProof(commit);
    expect(check.exists).to.equal(true);
    expect(check.pqcDigestCommitment).to.equal(pqc);

    await expect(
      adapter.anchorProof({ commitment: commit, subjectCommitment: subject, pqcDigestCommitment: pqc }),
    ).rejects.toThrow(/already anchored/i);
  });

  it("anchors audit checkpoints via Governance API and blocks read-only Auditors", async () => {
    const app = await buildApp({ logger: false });

    const adminLogin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "pritam@agentproof.dev", password: "AgentProof!2026" },
    });
    expect(adminLogin.statusCode).toBe(200);
    const adminToken = adminLogin.json().token as string;

    const audLogin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "sora@agentproof.dev", password: "AgentProof!2026" },
    });
    expect(audLogin.statusCode).toBe(200);
    const audToken = audLogin.json().token as string;

    // Auditor cannot anchor (write)
    const denyRes = await app.inject({
      method: "POST",
      url: "/api/v1/governance/audit/anchor",
      headers: { Authorization: `Bearer ${audToken}` },
    });
    expect(denyRes.statusCode).toBe(403);

    // Admin can anchor and read blockchain overview
    const anchorRes = await app.inject({
      method: "POST",
      url: "/api/v1/governance/audit/anchor",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(anchorRes.statusCode).toBe(201);
    const anchored = anchorRes.json();
    expect(anchored.tx_hash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(anchored.chain_id).toBeDefined();

    const overviewRes = await app.inject({
      method: "GET",
      url: "/api/v1/governance/blockchain",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(overviewRes.statusCode).toBe(200);
    expect(overviewRes.json().anchors.length).toBeGreaterThanOrEqual(1);

    await app.close();
  });
});
