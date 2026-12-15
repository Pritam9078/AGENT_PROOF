import type { FastifyRequest } from "fastify";
import { forbidden, unauthorized } from "../core/errors.js";
import { hasCapability, type Capability, type RoleName } from "../governance/capabilities.js";
import { resolveSessionToken, resolveWorkspaceMembership } from "../services/authService.js";
import { env } from "../config/env.js";

export interface RequestActor {
  authenticated: boolean;
  userId: string;
  workspaceId: string;
  userName: string;
  userEmail: string;
  userRole: RoleName;
}

declare module "fastify" {
  interface FastifyRequest {
    actor: RequestActor;
  }
}

export async function attachActorContext(req: FastifyRequest): Promise<void> {
  const authHeader = String(req.headers.authorization ?? "");
  if (authHeader.startsWith("Bearer ")) {
    const tok = authHeader.slice(7).trim();
    if (tok) {
      const session = await resolveSessionToken(tok);
      if (session) {
        const requestedWs = String(req.headers["x-workspace-id"] ?? "").trim();
        const isAuthOrPublic =
          req.url === "/api/health" ||
          req.url.startsWith("/api/v1/auth/") ||
          req.url.startsWith("/api/v1/public/");
        let activeWs = session.workspaceId;
        let activeUserId = session.userId;
        let activeRole = session.role;

        if (!isAuthOrPublic && requestedWs && requestedWs !== session.workspaceId) {
          const membership = await resolveWorkspaceMembership(session.email, requestedWs);
          if (!membership) {
            throw forbidden("You do not have active membership in the requested workspace.");
          }
          activeWs = requestedWs;
          activeUserId = membership.id;
          activeRole = membership.role;
        }

        req.actor = {
          authenticated: true,
          userId: activeUserId,
          workspaceId: activeWs,
          userName: session.name,
          userEmail: session.email,
          userRole: activeRole,
        };
        return;
      }
    }
  }

  // Test-suite header context when running Vitest integration tests without login ceremony
  if (env.NODE_ENV === "test") {
    const wsHeader = String(req.headers["x-workspace-id"] ?? "ws_core_ops").trim() || "ws_core_ops";
    const roleHeader = String(req.headers["x-operator-role"] ?? "admin").trim().toLowerCase();
    const validRole: RoleName = (["admin", "operator", "approver", "auditor"] as const).includes(roleHeader as RoleName)
      ? (roleHeader as RoleName)
      : "admin";
    const nameHeader = String(req.headers["x-operator-name"] ?? "Pritam Das").trim() || "Pritam Das";

    req.actor = {
      authenticated: true,
      userId: "usr_test",
      workspaceId: wsHeader,
      userName: nameHeader,
      userEmail: "test@agentproof.dev",
      userRole: validRole,
    };
    return;
  }

  req.actor = {
    authenticated: false,
    userId: "",
    workspaceId: "ws_core_ops",
    userName: "",
    userEmail: "",
    userRole: "auditor",
  };
}

export async function requireAuthenticated(req: FastifyRequest): Promise<void> {
  if (!req.actor?.authenticated) {
    throw unauthorized("Valid Bearer session token required. Sign in via /api/v1/auth/login.");
  }
}

export function requireCap(cap: Capability) {
  return async (req: FastifyRequest): Promise<void> => {
    if (!req.actor?.authenticated) {
      throw unauthorized("Valid Bearer session token required. Sign in via /api/v1/auth/login.");
    }
    if (!hasCapability(req.actor.userRole, cap)) {
      throw forbidden(`Role "${req.actor.userRole}" lacks capability "${cap}".`);
    }
  };
}

export function requireRole(...roles: RoleName[]) {
  return async (req: FastifyRequest): Promise<void> => {
    if (!req.actor?.authenticated) {
      throw unauthorized("Valid Bearer session token required. Sign in via /api/v1/auth/login.");
    }
    if (!roles.includes(req.actor.userRole)) {
      throw forbidden(`Role "${req.actor.userRole}" is not authorized. Required role: ${roles.join(" | ")}.`);
    }
  };
}
