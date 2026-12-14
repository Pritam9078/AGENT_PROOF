import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { createWorkflow, getWorkflowRun, listWorkflowRuns, listWorkflows } from "../services/workflowService.js";
import { retryWorkflowRun, startWorkflowExecution } from "../orchestration/workflowEngine.js";
import { requireCap } from "./authMiddleware.js";

const createWorkflowSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(500),
  executionMode: z.enum(["sequential", "parallel", "hybrid"]).default("sequential"),
  nodes: z
    .array(
      z.object({
        stepKey: z.string().trim().min(1).max(40),
        agentId: z.string().trim().min(2),
        taskTitle: z.string().trim().min(3).max(140),
        toolName: z.string().trim().min(2).max(64),
        executionGroup: z.coerce.number().int().min(1).max(20),
        simulateFailure: z.boolean().optional(),
      }),
    )
    .min(1),
});

export async function workflowRoutes(app: FastifyInstance) {
  app.get("/api/v1/workflows", { preHandler: requireCap("workflows.view") }, async (req) => {
    const [workflows, runs] = await Promise.all([
      listWorkflows(req.actor.workspaceId),
      listWorkflowRuns(req.actor.workspaceId, 18),
    ]);
    return { workflows, runs };
  });

  app.post("/api/v1/workflows", { preHandler: requireCap("workflows.execute") }, async (req, reply) => {
    const body = createWorkflowSchema.parse(req.body);
    const created = await createWorkflow(req.actor.workspaceId, req.actor.userName, body);
    return reply.code(201).send(created);
  });

  app.post("/api/v1/workflows/:workflowId/execute", { preHandler: requireCap("workflows.execute") }, async (req, reply) => {
    const { workflowId } = req.params as { workflowId: string };
    const body = z
      .object({
        inputSummary: z.string().trim().min(3).max(500).default("Manual orchestration run"),
      })
      .parse(req.body ?? {});
    const run = await startWorkflowExecution({
      workspaceId: req.actor.workspaceId,
      workflowId,
      inputSummary: body.inputSummary,
      actorName: req.actor.userName,
    });
    return reply.code(201).send(await getWorkflowRun(req.actor.workspaceId, run.id));
  });

  app.post(
    "/api/v1/workflows/:workflowId/execute-stream",
    { preHandler: requireCap("workflows.execute") },
    async (req, reply) => {
      const { workflowId } = req.params as { workflowId: string };
      const body = z
        .object({
          inputSummary: z.string().trim().min(3).max(500).default("Live streaming orchestration run"),
        })
        .parse(req.body ?? {});

      const origin = String(req.headers.origin ?? "");
      reply.hijack();
      const headers: Record<string, string> = {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      };
      if (origin) {
        headers["Access-Control-Allow-Origin"] = origin;
        headers["Access-Control-Allow-Credentials"] = "true";
      }
      reply.raw.writeHead(200, headers);

      const writeEvent = (event: string, data: unknown) => {
        reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      try {
        const run = await startWorkflowExecution({
          workspaceId: req.actor.workspaceId,
          workflowId,
          inputSummary: body.inputSummary,
          actorName: req.actor.userName,
          triggerSource: "stream",
          onEvent: ({ event, data }) => writeEvent(event, data),
        });
        const fullRun = await getWorkflowRun(req.actor.workspaceId, run.id);
        writeEvent("run_completed", { run: fullRun });
      } catch (err: any) {
        writeEvent("run_error", { message: err?.message ?? "Execution failed" });
      } finally {
        reply.raw.end();
      }
    },
  );

  app.get("/api/v1/workflow-runs/:runId", { preHandler: requireCap("workflows.view") }, async (req) => {
    const { runId } = req.params as { runId: string };
    return getWorkflowRun(req.actor.workspaceId, runId);
  });

  app.post("/api/v1/workflow-runs/:runId/retry", { preHandler: requireCap("workflows.execute") }, async (req) => {
    const { runId } = req.params as { runId: string };
    await retryWorkflowRun(req.actor.workspaceId, runId, req.actor.userName);
    return getWorkflowRun(req.actor.workspaceId, runId);
  });
}
