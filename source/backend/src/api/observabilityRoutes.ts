import type { FastifyInstance } from "fastify";
import { listLogs, listTraces } from "../observability/telemetryService.js";
import { getAnalyticsReport } from "../services/analyticsService.js";
import { requireCap } from "./authMiddleware.js";

export async function observabilityRoutes(app: FastifyInstance) {
  app.get("/api/v1/observability", { preHandler: requireCap("observability.view") }, async (req) => {
    const q = req.query as { level?: string; search?: string };
    const [traces, logs, analytics] = await Promise.all([
      listTraces(req.actor.workspaceId, 40),
      listLogs(req.actor.workspaceId, { level: q.level, search: q.search, limit: 100 }),
      getAnalyticsReport(req.actor.workspaceId),
    ]);
    return {
      traces,
      logs,
      tokenTrend: analytics.tokenTrend,
      agentLatency: analytics.agentPerformance,
      failureBreakdown: analytics.failureBreakdown,
    };
  });
}
