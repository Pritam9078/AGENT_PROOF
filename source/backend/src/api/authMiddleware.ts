import type { FastifyRequest } from "fastify";
import { forbidden } from "../core/errors.js";
import { hasCapability, type Capability, type RoleName } from "../governance/capabilities.js";

export interface RequestActor {
  workspaceId: string;
  userName: string;
  userRole: RoleName;
}

declare module "fastify" {
  interface FastifyRequest {
    actor: RequestActor;
  }
}

export async function attachActorContext(req: FastifyRequest): Promise<void> {
  const wsHeader = String(req.headers["x-workspace-id"] ?? "ws_core_ops").trim() || "ws_core_ops";
  const roleHeader = String(req.headers["x-operator-role"] ?? "admin").trim().toLowerCase();
  const validRole: RoleName = (["admin", "operator", "approver", "auditor"] as const).includes(roleHeader as RoleName)
    ? (roleHeader as RoleName)
    : "admin";
  const nameHeader = String(req.headers["x-operator-name"] ?? "Pritam Das").trim() || "Pritam Das";

  req.actor = {
    workspaceId: wsHeader,
    userName: nameHeader,
    userRole: validRole,
  };
}

export function requireCap(cap: Capability) {
  return async (req: FastifyRequest): Promise<void> => {
    if (!hasCapability(req.actor.userRole, cap)) {
      throw forbidden(`Role "${req.actor.userRole}" lacks capability "${cap}".`);
    }
  };
}
