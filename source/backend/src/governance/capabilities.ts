export type RoleName = "admin" | "operator" | "approver" | "auditor";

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

export const ROLE_CAPABILITIES: Record<RoleName, Capability[]> = {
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

export function hasCapability(role: string, capability: Capability): boolean {
  const list = ROLE_CAPABILITIES[role as RoleName] ?? [];
  return list.includes(capability);
}
