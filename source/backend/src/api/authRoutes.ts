import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { changeOwnPassword, loginWithPassword, logoutSession, registerOperator } from "../services/authService.js";
import { ROLE_CAPABILITIES } from "../governance/capabilities.js";
import { requireAuthenticated } from "./authMiddleware.js";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4).max(128),
  workspaceId: z.string().optional(),
});

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  workspaceId: z.string().optional(),
});

export async function authRoutes(app: FastifyInstance) {
  app.post("/api/v1/auth/login", async (req, reply) => {
    const body = loginSchema.parse(req.body);
    const result = await loginWithPassword(body);
    return reply.send(result);
  });

  app.post("/api/v1/auth/register", async (req, reply) => {
    const body = registerSchema.parse(req.body);
    const result = await registerOperator(body);
    return reply.code(201).send(result);
  });

  app.post("/api/v1/auth/logout", async (req) => {
    const auth = req.headers.authorization || "";
    if (auth.startsWith("Bearer ")) {
      await logoutSession(auth.slice(7).trim());
    }
    return { ok: true };
  });

  app.post("/api/v1/auth/change-password", { preHandler: requireAuthenticated }, async (req) => {
    const body = z
      .object({
        currentPassword: z.string().min(4).max(128),
        newPassword: z.string().min(8).max(128),
      })
      .parse(req.body);
    return changeOwnPassword({
      userId: req.actor.userId,
      workspaceId: req.actor.workspaceId,
      userName: req.actor.userName,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    });
  });

  app.get("/api/v1/auth/me", { preHandler: requireAuthenticated }, async (req) => {
    return {
      user: {
        id: req.actor.userId,
        name: req.actor.userName,
        email: req.actor.userEmail,
        role: req.actor.userRole,
        workspaceId: req.actor.workspaceId,
      },
      capabilities: ROLE_CAPABILITIES[req.actor.userRole] ?? [],
    };
  });
}
