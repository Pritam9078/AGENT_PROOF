import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  anchorAuditCheckpointOnChain,
  appendAuditEvent,
  createPolicy,
  getBlockchainOverview,
  listAuditLogs,
  listGuardrailScans,
  listPolicies,
  listPolicyAlerts,
  resolvePolicyAlert,
  togglePolicy,
  verifyAuditChain,
} from "../services/governanceService.js";
import { exportAuditBundle } from "../services/adminService.js";
import { scanPromptAndPayload } from "../governance/guardrailScanner.js";
import { ROLE_CAPABILITIES } from "../governance/capabilities.js";
import { requireCap } from "./authMiddleware.js";

const policySchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(400),
  ruleType: z.enum(["tool_restriction", "hitl_gate", "budget_cap", "rate_guard"]),
  targetScope: z.string().trim().min(1).default("all_agents"),
  restrictedTools: z.array(z.string().trim()).default([]),
  hitlTools: z.array(z.string().trim()).default([]),
  maxTokensLimit: z.coerce.number().int().min(100).max(500000).default(15000),
  maxCostUsd: z.coerce.number().positive().max(1000).default(2.0),
  riskLevel: z.enum(["low", "medium", "high", "critical"]).default("medium"),
});

export async function governanceRoutes(app: FastifyInstance) {
  app.get("/api/v1/governance", { preHandler: requireCap("governance.view") }, async (req) => {
    const [policies, alerts, auditLogs, chainStatus, guardrailScans, blockchain] = await Promise.all([
      listPolicies(req.actor.workspaceId),
      listPolicyAlerts(req.actor.workspaceId),
      listAuditLogs(req.actor.workspaceId, 80),
      verifyAuditChain(req.actor.workspaceId),
      listGuardrailScans(req.actor.workspaceId, 30),
      getBlockchainOverview(req.actor.workspaceId),
    ]);
    return {
      policies,
      alerts,
      auditLogs,
      chainStatus,
      guardrailScans,
      blockchain,
      roleMatrix: ROLE_CAPABILITIES,
    };
  });

  app.post("/api/v1/governance/policies", { preHandler: requireCap("governance.manage") }, async (req, reply) => {
    const body = policySchema.parse(req.body);
    const created = await createPolicy(req.actor.workspaceId, req.actor.userName, body);
    return reply.code(201).send(created);
  });

  app.patch("/api/v1/governance/policies/:policyId", { preHandler: requireCap("governance.manage") }, async (req) => {
    const { policyId } = req.params as { policyId: string };
    const body = z.object({ enabled: z.boolean() }).parse(req.body);
    return togglePolicy(req.actor.workspaceId, policyId, body.enabled, req.actor.userName);
  });

  app.post("/api/v1/governance/alerts/:alertId/resolve", { preHandler: requireCap("governance.manage") }, async (req) => {
    const { alertId } = req.params as { alertId: string };
    return resolvePolicyAlert(req.actor.workspaceId, alertId, req.actor.userName);
  });

  app.get("/api/v1/governance/audit/verify", { preHandler: requireCap("governance.view") }, async (req) => {
    return verifyAuditChain(req.actor.workspaceId);
  });

  app.get("/api/v1/governance/blockchain", { preHandler: requireCap("governance.view") }, async (req) => {
    return getBlockchainOverview(req.actor.workspaceId);
  });

  app.post("/api/v1/governance/audit/anchor", { preHandler: requireCap("governance.manage") }, async (req, reply) => {
    const anchored = await anchorAuditCheckpointOnChain(req.actor.workspaceId, req.actor.userName);
    return reply.code(201).send(anchored);
  });

  app.post("/api/v1/governance/pqc/verify", { preHandler: requireCap("governance.view") }, async (req) => {
    const verified = await verifyAuditChain(req.actor.workspaceId);
    await appendAuditEvent({
      workspaceId: req.actor.workspaceId,
      actorType: "user",
      actorName: req.actor.userName,
      action: "pqc.attested",
      resourceType: "audit_ledger",
      resourceId: req.actor.workspaceId,
      outcome: verified.valid && verified.pqc.dsaVerified && verified.pqc.kemEnvelopeVerified ? "allow" : "deny",
      detail: {
        sha3HeadHash: verified.pqc.sha3HeadHash.slice(0, 24),
        dsaFingerprint: verified.pqc.dsaFingerprint,
        kemEnvelopeVerified: verified.pqc.kemEnvelopeVerified,
      },
    });
    return verifyAuditChain(req.actor.workspaceId);
  });

  app.get("/api/v1/governance/audit/export", { preHandler: requireCap("governance.view") }, async (req, reply) => {
    const q = req.query as { format?: string };
    const bundle = await exportAuditBundle(req.actor.workspaceId);
    if (q.format === "csv") {
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const header = "seq,id,actor_type,actor_name,action,resource_type,resource_id,outcome,event_hash,prev_hash,created_at";
      const rows = bundle.records.map((r) =>
        [
          r.seq,
          r.id,
          r.actorType,
          r.actorName,
          r.action,
          r.resourceType,
          r.resourceId,
          r.outcome,
          r.eventHash,
          r.prevHash,
          r.createdAt,
        ]
          .map(esc)
          .join(","),
      );
      return reply
        .header("Content-Type", "text/csv; charset=utf-8")
        .header("Content-Disposition", `attachment; filename="agentproof-audit-${req.actor.workspaceId}.csv"`)
        .send([header, ...rows].join("\n"));
    }

    return reply
      .header("Content-Type", "application/json; charset=utf-8")
      .header("Content-Disposition", `attachment; filename="agentproof-certificate-${req.actor.workspaceId}.json"`)
      .send(bundle);
  });

  app.post("/api/v1/public/guardrail-scan", async (req) => {
    const body = z.object({ prompt: z.string().max(2000).default("") }).parse(req.body ?? {});
    return scanPromptAndPayload(body.prompt);
  });
}
