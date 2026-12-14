import type { FastifyInstance } from "fastify";
import { getOverviewMetrics } from "../services/analyticsService.js";
import { requireCap } from "./authMiddleware.js";

export async function overviewRoutes(app: FastifyInstance) {
  app.get("/api/v1/overview", { preHandler: requireCap("agents.view") }, async (req) => {
    return getOverviewMetrics(req.actor.workspaceId);
  });
}
