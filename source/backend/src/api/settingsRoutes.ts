import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  addWorkspaceUser,
  getSettings,
  listWorkspaces,
  updateSettings,
  updateWorkspaceUserRole,
} from "../services/settingsService.js";
import { requireAuthenticated, requireCap, requireRole } from "./authMiddleware.js";

export async function settingsRoutes(app: FastifyInstance) {
  app.get("/api/v1/workspaces", { preHandler: requireAuthenticated }, async (req) => {
    return { items: await listWorkspaces(req.actor.userEmail) };
  });

  app.get("/api/v1/settings", { preHandler: requireCap("settings.view") }, async (req) => {
    return getSettings(req.actor.workspaceId, req.actor.userRole === "admin");
  });

  app.patch("/api/v1/settings", { preHandler: requireCap("settings.manage") }, async (req) => {
    const body = z
      .object({
        workspaceName: z.string().trim().min(2).max(100).optional(),
        environment: z.enum(["production", "staging", "development"]).optional(),
        providerMode: z.enum(["simulator", "groq", "openai_compat"]).optional(),
        defaultModel: z.string().trim().min(2).max(80).optional(),
        apiEndpoint: z.string().url().optional(),
        hitlAutoEscalate: z.boolean().optional(),
        notifyOnFailure: z.boolean().optional(),
        notifyOnPolicyHit: z.boolean().optional(),
        notifyOnApproval: z.boolean().optional(),
        retentionDays: z.coerce.number().int().min(7).max(3650).optional(),
      })
      .parse(req.body);
    return updateSettings(req.actor.workspaceId, req.actor.userName, body);
  });

  app.post("/api/v1/settings/users", { preHandler: requireRole("admin") }, async (req, reply) => {
    const body = z
      .object({
        name: z.string().trim().min(2).max(80),
        email: z.string().email(),
        role: z.enum(["admin", "operator", "approver", "auditor"]),
      })
      .parse(req.body);
    return reply.code(201).send(await addWorkspaceUser(req.actor.workspaceId, req.actor.userName, body));
  });

  app.patch("/api/v1/settings/users/:userId", { preHandler: requireRole("admin") }, async (req) => {
    const { userId } = req.params as { userId: string };
    const body = z.object({ role: z.enum(["admin", "operator", "approver", "auditor"]) }).parse(req.body);
    return updateWorkspaceUserRole(req.actor.workspaceId, userId, body.role, req.actor.userName);
  });
}
