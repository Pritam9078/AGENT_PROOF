import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  adminResetUserPassword,
  createNewWorkspace,
  getAdminOverview,
  revokeAuthSession,
  setWorkspaceUserStatus,
} from "../services/adminService.js";
import { dispatchWorkspaceWebhook, upsertWebhookConfig } from "../services/webhookService.js";
import { requireCap } from "./authMiddleware.js";

export async function adminRoutes(app: FastifyInstance) {
  app.get("/api/v1/admin/overview", { preHandler: requireCap("settings.manage") }, async (req) => {
    return getAdminOverview(req.actor.workspaceId);
  });

  app.post("/api/v1/admin/sessions/:sessionId/revoke", { preHandler: requireCap("settings.manage") }, async (req) => {
    const { sessionId } = req.params as { sessionId: string };
    return revokeAuthSession(req.actor.workspaceId, sessionId, req.actor.userName);
  });

  app.patch("/api/v1/admin/users/:userId/status", { preHandler: requireCap("settings.manage") }, async (req) => {
    const { userId } = req.params as { userId: string };
    const body = z.object({ status: z.enum(["active", "suspended"]) }).parse(req.body);
    return setWorkspaceUserStatus(req.actor.workspaceId, userId, body.status, req.actor.userId, req.actor.userName);
  });

  app.post("/api/v1/admin/users/:userId/reset-password", { preHandler: requireCap("settings.manage") }, async (req) => {
    const { userId } = req.params as { userId: string };
    const body = z.object({ newPassword: z.string().min(8).max(128) }).parse(req.body);
    return adminResetUserPassword(req.actor.workspaceId, userId, body.newPassword, req.actor.userName);
  });

  app.post("/api/v1/admin/workspaces", { preHandler: requireCap("settings.manage") }, async (req, reply) => {
    const body = z
      .object({
        name: z.string().trim().min(2).max(80),
        environment: z.enum(["production", "staging", "development"]).default("staging"),
      })
      .parse(req.body);

    const created = await createNewWorkspace(
      { userId: req.actor.userId, userName: req.actor.userName, userEmail: req.actor.userEmail },
      req.actor.workspaceId,
      body,
    );
    return reply.code(201).send(created);
  });

  app.put("/api/v1/admin/webhook", { preHandler: requireCap("settings.manage") }, async (req) => {
    const body = z
      .object({
        webhookUrl: z.string().trim().max(400),
        enabled: z.boolean(),
        onFailure: z.boolean().default(true),
        onPolicyBlock: z.boolean().default(true),
        onHitl: z.boolean().default(true),
      })
      .parse(req.body);
    return upsertWebhookConfig(req.actor.workspaceId, body);
  });

  app.post("/api/v1/admin/webhook/test", { preHandler: requireCap("settings.manage") }, async (req) => {
    return dispatchWorkspaceWebhook({
      workspaceId: req.actor.workspaceId,
      eventType: "webhook.test",
      title: "AgentProof Admin Test Webhook",
      detail: { triggeredBy: req.actor.userName, workspaceId: req.actor.workspaceId },
      force: true,
    });
  });
}
