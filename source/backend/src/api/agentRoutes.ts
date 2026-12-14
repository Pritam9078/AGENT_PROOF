import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  bumpAgentVersion,
  controlAgentLifecycle,
  getAgentDetails,
  listAgents,
  registerAgent,
} from "../services/agentService.js";
import { requireCap } from "./authMiddleware.js";

const registerSchema = z.object({
  name: z.string().trim().min(2).max(64),
  roleTitle: z.string().trim().min(2).max(100),
  description: z.string().trim().min(5).max(500),
  modelProvider: z.string().trim().min(2).max(50).default("simulator"),
  modelName: z.string().trim().min(2).max(80).default("gpt-4o-mini"),
  capabilities: z.array(z.string().trim()).min(1),
  tools: z.array(z.string().trim()).min(1),
  maxTokensPerRun: z.coerce.number().int().min(500).max(200000).default(10000),
  costLimitUsd: z.coerce.number().positive().max(100).default(2.0),
  version: z.string().trim().optional(),
});

const versionSchema = z.object({
  version: z.string().trim().min(2).max(32),
  modelProvider: z.string().trim().min(2).max(50),
  modelName: z.string().trim().min(2).max(80),
  changelog: z.string().trim().min(3).max(300),
  tools: z.array(z.string().trim()).optional(),
});

export async function agentRoutes(app: FastifyInstance) {
  app.get("/api/v1/agents", { preHandler: requireCap("agents.view") }, async (req) => {
    return { items: await listAgents(req.actor.workspaceId) };
  });

  app.get("/api/v1/agents/:agentId", { preHandler: requireCap("agents.view") }, async (req) => {
    const { agentId } = req.params as { agentId: string };
    return getAgentDetails(req.actor.workspaceId, agentId);
  });

  app.post("/api/v1/agents", { preHandler: requireCap("agents.manage") }, async (req, reply) => {
    const body = registerSchema.parse(req.body);
    const created = await registerAgent(req.actor.workspaceId, req.actor.userName, body);
    return reply.code(201).send(created);
  });

  app.post("/api/v1/agents/:agentId/lifecycle", { preHandler: requireCap("agents.manage") }, async (req) => {
    const { agentId } = req.params as { agentId: string };
    const body = z.object({ action: z.enum(["start", "pause", "stop", "restart"]) }).parse(req.body);
    return controlAgentLifecycle(req.actor.workspaceId, agentId, body.action, req.actor.userName);
  });

  app.post("/api/v1/agents/:agentId/versions", { preHandler: requireCap("agents.manage") }, async (req) => {
    const { agentId } = req.params as { agentId: string };
    const body = versionSchema.parse(req.body);
    return bumpAgentVersion(req.actor.workspaceId, agentId, req.actor.userName, body);
  });
}
