import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { decideApproval, listApprovals } from "../services/approvalService.js";
import { requireCap } from "./authMiddleware.js";

export async function approvalRoutes(app: FastifyInstance) {
  app.get("/api/v1/approvals", { preHandler: requireCap("approvals.view") }, async (req) => {
    const q = req.query as { status?: string };
    return { items: await listApprovals(req.actor.workspaceId, q.status) };
  });

  app.post("/api/v1/approvals/:approvalId/decide", { preHandler: requireCap("approvals.decide") }, async (req) => {
    const { approvalId } = req.params as { approvalId: string };
    const body = z
      .object({
        decision: z.enum(["approved", "rejected"]),
        reviewerNotes: z.string().trim().max(500).default(""),
      })
      .parse(req.body);

    return decideApproval({
      workspaceId: req.actor.workspaceId,
      approvalId,
      decision: body.decision,
      reviewerName: req.actor.userName,
      reviewerNotes: body.reviewerNotes,
    });
  });
}
