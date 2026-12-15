import type { RoleName } from "@/types";

export type Capability =
  | "agents.view"
  | "agents.manage"
  | "workflows.view"
  | "workflows.execute"
  | "observability.view"
  | "governance.view"
  | "governance.manage"
  | "approvals.view"
  | "approvals.decide"
  | "analytics.view"
  | "settings.view"
  | "settings.manage";

const ROLE_CAPABILITIES: Record<RoleName, Capability[]> = {
  admin: [
    "agents.view",
    "agents.manage",
    "workflows.view",
    "workflows.execute",
    "observability.view",
    "governance.view",
    "governance.manage",
    "approvals.view",
    "approvals.decide",
    "analytics.view",
    "settings.view",
    "settings.manage",
  ],
  operator: [
    "agents.view",
    "agents.manage",
    "workflows.view",
    "workflows.execute",
    "observability.view",
    "governance.view",
    "approvals.view",
    "analytics.view",
    "settings.view",
  ],
  approver: [
    "agents.view",
    "workflows.view",
    "observability.view",
    "governance.view",
    "approvals.view",
    "approvals.decide",
    "analytics.view",
    "settings.view",
  ],
  auditor: [
    "agents.view",
    "workflows.view",
    "observability.view",
    "governance.view",
    "approvals.view",
    "analytics.view",
    "settings.view",
  ],
};

export function hasCapability(role: RoleName, capability: Capability): boolean {
  return (ROLE_CAPABILITIES[role] ?? []).includes(capability);
}
