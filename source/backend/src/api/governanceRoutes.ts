import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  createPolicy,
  listAuditLogs,
  listPolicies,
  listPolicyAlerts,
  resolvePolicyAlert,
  togglePolicy,
  verifyAuditChain,
} from "../services/governanceService.js";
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
    const [policies, alerts, auditLogs, chainStatus] = await Promise.all([
      listPolicies(req.actor.workspaceId),
      listPolicyAlerts(req.actor.workspaceId),
      listAuditLogs(req.actor.workspaceId, 80),
      verifyAuditChain(req.actor.workspaceId),
    ]);
    return {
      policies,
      alerts,
      auditLogs,
      chainStatus,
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
}
