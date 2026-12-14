import { getDb } from "../database/client.js";
import { computeAuditHash } from "../core/hash.js";
import { newId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { notFound } from "../core/errors.js";
import type { PolicyRule, RiskLevel } from "../governance/policyEngine.js";

const GENESIS_HASH = "0".repeat(64);

export function appendAuditEvent(params: {
  workspaceId: string;
  actorType: "user" | "agent" | "system";
  actorName: string;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: "allow" | "deny" | "info";
  detail?: Record<string, unknown>;
  createdAt?: string;
}) {
  const db = getDb();
  const last = db
    .prepare(`SELECT seq, event_hash FROM audit_logs WHERE workspace_id = ? ORDER BY seq DESC LIMIT 1`)
    .get(params.workspaceId);

  const seq = last ? Number(last.seq) + 1 : 1;
  const prevHash = last ? String(last.event_hash) : GENESIS_HASH;
  const createdAt = params.createdAt ?? nowIso();
  const detail = params.detail ?? {};
  const id = newId("aud");

  const eventHash = computeAuditHash(prevHash, {
    id,
    workspaceId: params.workspaceId,
    seq,
    actorType: params.actorType,
    actorName: params.actorName,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    outcome: params.outcome,
    detail,
    createdAt,
  });

  db.prepare(
    `INSERT INTO audit_logs (id, workspace_id, seq, actor_type, actor_name, action, resource_type, resource_id, outcome, detail_json, prev_hash, event_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    params.workspaceId,
    seq,
    params.actorType,
    params.actorName,
    params.action,
    params.resourceType,
    params.resourceId,
    params.outcome,
    JSON.stringify(detail),
    prevHash,
    eventHash,
    createdAt,
  );

  return { id, seq, prevHash, eventHash, createdAt };
}

export function verifyAuditChain(workspaceId: string) {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM audit_logs WHERE workspace_id = ? ORDER BY seq ASC`)
    .all(workspaceId);

  let expectedPrev = GENESIS_HASH;
  for (const row of rows) {
    if (row.prev_hash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtSeq: row.seq,
        reason: `Previous hash mismatch at sequence #${row.seq}`,
        headHash: rows[rows.length - 1]?.event_hash ?? GENESIS_HASH,
      };
    }
    const recomputed = computeAuditHash(row.prev_hash, {
      id: row.id,
      workspaceId: row.workspace_id,
      seq: row.seq,
      actorType: row.actor_type,
      actorName: row.actor_name,
      action: row.action,
      resourceType: row.resource_type,
      resourceId: row.resource_id,
      outcome: row.outcome,
      detail: JSON.parse(row.detail_json || "{}"),
      createdAt: row.created_at,
    });
    if (recomputed !== row.event_hash) {
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtSeq: row.seq,
        reason: `Event payload hash mismatch at sequence #${row.seq}`,
        headHash: rows[rows.length - 1]?.event_hash ?? GENESIS_HASH,
      };
    }
    expectedPrev = row.event_hash;
  }

  return {
    valid: true,
    checkedCount: rows.length,
    brokenAtSeq: null,
    reason: "All audit records verified sequentially via SHA-256 chain.",
    headHash: expectedPrev,
  };
}

export function listAuditLogs(workspaceId: string, limit = 80) {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM audit_logs WHERE workspace_id = ? ORDER BY seq DESC LIMIT ?`)
    .all(workspaceId, limit)
    .map((r) => ({ ...r, detail: JSON.parse(r.detail_json || "{}") }));
}

export function listPolicies(workspaceId: string): Array<PolicyRule & { description: string; version: number; updatedAt: string }> {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM governance_policies WHERE workspace_id = ? ORDER BY updated_at DESC`)
    .all(workspaceId);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    ruleType: r.rule_type,
    targetScope: r.target_scope,
    restrictedTools: JSON.parse(r.restricted_tools_json || "[]"),
    hitlTools: JSON.parse(r.hitl_tools_json || "[]"),
    maxTokensLimit: r.max_tokens_limit,
    maxCostUsd: r.max_cost_usd,
    riskLevel: r.risk_level,
    enabled: Boolean(r.enabled),
    version: r.version,
    updatedAt: r.updated_at,
  }));
}

export function createPolicy(
  workspaceId: string,
  actorName: string,
  input: {
    name: string;
    description: string;
    ruleType: "tool_restriction" | "hitl_gate" | "budget_cap" | "rate_guard";
    targetScope: string;
    restrictedTools: string[];
    hitlTools: string[];
    maxTokensLimit: number;
    maxCostUsd: number;
    riskLevel: RiskLevel;
  },
) {
  const db = getDb();
  const id = newId("pol");
  const ts = nowIso();
  db.prepare(
    `INSERT INTO governance_policies (id, workspace_id, name, description, rule_type, target_scope, restricted_tools_json, hitl_tools_json, max_tokens_limit, max_cost_usd, risk_level, enabled, version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
  ).run(
    id,
    workspaceId,
    input.name,
    input.description,
    input.ruleType,
    input.targetScope,
    JSON.stringify(input.restrictedTools),
    JSON.stringify(input.hitlTools),
    input.maxTokensLimit,
    input.maxCostUsd,
    input.riskLevel,
    ts,
    ts,
  );

  appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "policy.created",
    resourceType: "policy",
    resourceId: id,
    outcome: "allow",
    detail: { name: input.name, ruleType: input.ruleType, riskLevel: input.riskLevel },
  });

  return listPolicies(workspaceId).find((p) => p.id === id)!;
}

export function togglePolicy(workspaceId: string, policyId: string, enabled: boolean, actorName: string) {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM governance_policies WHERE id = ? AND workspace_id = ?`).get(policyId, workspaceId);
  if (!existing) throw notFound("Governance policy");
  db.prepare(`UPDATE governance_policies SET enabled = ?, version = version + 1, updated_at = ? WHERE id = ?`).run(
    enabled ? 1 : 0,
    nowIso(),
    policyId,
  );
  appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: enabled ? "policy.enabled" : "policy.disabled",
    resourceType: "policy",
    resourceId: policyId,
    outcome: "allow",
    detail: { name: existing.name },
  });
  return listPolicies(workspaceId).find((p) => p.id === policyId)!;
}

export function recordPolicyAlert(params: {
  workspaceId: string;
  policyId?: string | null;
  policyName: string;
  agentId?: string | null;
  agentName: string;
  severity: RiskLevel;
  title: string;
  detail: string;
  createdAt?: string;
}) {
  const db = getDb();
  const id = newId("alt");
  db.prepare(
    `INSERT INTO policy_alerts (id, workspace_id, policy_id, policy_name, agent_id, agent_name, severity, title, detail, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
  ).run(
    id,
    params.workspaceId,
    params.policyId ?? null,
    params.policyName,
    params.agentId ?? null,
    params.agentName,
    params.severity,
    params.title,
    params.detail,
    params.createdAt ?? nowIso(),
  );
  return id;
}

export function listPolicyAlerts(workspaceId: string) {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM policy_alerts WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 50`)
    .all(workspaceId);
}

export function resolvePolicyAlert(workspaceId: string, alertId: string, actorName: string) {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM policy_alerts WHERE id = ? AND workspace_id = ?`).get(alertId, workspaceId);
  if (!existing) throw notFound("Policy alert");
  db.prepare(`UPDATE policy_alerts SET status = 'resolved' WHERE id = ?`).run(alertId);
  appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "alert.resolved",
    resourceType: "policy_alert",
    resourceId: alertId,
    outcome: "allow",
    detail: { title: existing.title },
  });
  return db.prepare(`SELECT * FROM policy_alerts WHERE id = ?`).get(alertId);
}
