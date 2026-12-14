import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { listEvalRuns, runAgentSandboxTest, runComparativeEval } from "../services/evalService.js";
import { requireCap } from "./authMiddleware.js";

export async function evalRoutes(app: FastifyInstance) {
  app.post("/api/v1/agents/:agentId/sandbox", { preHandler: requireCap("workflows.execute") }, async (req) => {
    const { agentId } = req.params as { agentId: string };
    const body = z
      .object({
        toolName: z.string().trim().min(2).max(80),
        prompt: z.string().trim().min(2).max(2000),
      })
      .parse(req.body);

    return runAgentSandboxTest({
      workspaceId: req.actor.workspaceId,
      agentId,
      toolName: body.toolName,
      prompt: body.prompt,
      actorName: req.actor.userName,
    });
  });

  app.get("/api/v1/evals", { preHandler: requireCap("analytics.view") }, async (req) => {
    return { items: await listEvalRuns(req.actor.workspaceId) };
  });

  app.post("/api/v1/evals/run", { preHandler: requireCap("workflows.execute") }, async (req, reply) => {
    const body = z
      .object({
        scenarioName: z.string().trim().min(2).max(120),
        prompt: z.string().trim().min(4).max(2000),
        baselineAgentId: z.string().trim().min(2),
        candidateAgentId: z.string().trim().min(2),
        baselineModelOverride: z.string().trim().optional(),
        candidateModelOverride: z.string().trim().optional(),
      })
      .parse(req.body);

    const created = await runComparativeEval({
      workspaceId: req.actor.workspaceId,
      scenarioName: body.scenarioName,
      prompt: body.prompt,
      baselineAgentId: body.baselineAgentId,
      candidateAgentId: body.candidateAgentId,
      baselineModelOverride: body.baselineModelOverride,
      candidateModelOverride: body.candidateModelOverride,
      actorName: req.actor.userName,
    });
    return reply.code(201).send(created);
  });
}
