import type { FastifyInstance } from "fastify";
import { getAnalyticsReport } from "../services/analyticsService.js";
import { requireCap } from "./authMiddleware.js";

export async function analyticsRoutes(app: FastifyInstance) {
  app.get("/api/v1/analytics", { preHandler: requireCap("analytics.view") }, async (req) => {
    return getAnalyticsReport(req.actor.workspaceId);
  });
}
