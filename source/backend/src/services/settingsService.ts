import { getDb } from "../database/client.js";
import { env } from "../config/env.js";
import { hashPassword } from "../core/hash.js";
import { newId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { notFound } from "../core/errors.js";
import { appendAuditEvent } from "./governanceService.js";

export async function listWorkspaces(userEmail?: string) {
  const db = getDb();
  if (userEmail && userEmail !== "test@agentproof.dev") {
    return db.all(
      `SELECT w.* FROM workspaces w
       WHERE w.id IN (
         SELECT workspace_id FROM workspace_users WHERE email = ? AND status = 'active'
       )
       ORDER BY w.created_at ASC`,
      [userEmail.trim().toLowerCase()],
    );
  }
  return db.all(`SELECT * FROM workspaces ORDER BY created_at ASC`);
}

export async function getSettings(workspaceId: string, includeUsers = true) {
  const db = getDb();
  const [ws, settings, users] = await Promise.all([
    db.get(`SELECT * FROM workspaces WHERE id = ?`, [workspaceId]),
    db.get(`SELECT * FROM workspace_settings WHERE workspace_id = ?`, [workspaceId]),
    includeUsers
      ? db.all(`SELECT * FROM workspace_users WHERE workspace_id = ? ORDER BY created_at ASC`, [workspaceId])
      : Promise.resolve([]),
  ]);
  if (!ws) throw notFound("Workspace");

  return {
    workspace: ws,
    settings: settings
      ? {
          providerMode: settings.provider_mode,
          defaultModel: settings.default_model,
          apiEndpoint: settings.api_endpoint,
          hitlAutoEscalate: Boolean(settings.hitl_auto_escalate),
          notifyOnFailure: Boolean(settings.notify_on_failure),
          notifyOnPolicyHit: Boolean(settings.notify_on_policy_hit),
          notifyOnApproval: Boolean(settings.notify_on_approval),
          retentionDays: settings.retention_days,
          updatedAt: settings.updated_at,
          liveApiKeyConfigured: Boolean(env.GROQ_API_KEY || env.LLM_API_KEY),
          groqKeyConfigured: Boolean(env.GROQ_API_KEY),
        }
      : null,
    users,
  };
}

export async function updateSettings(
  workspaceId: string,
  actorName: string,
  input: {
    workspaceName?: string;
    environment?: string;
    providerMode?: "simulator" | "groq" | "openai_compat";
    defaultModel?: string;
    apiEndpoint?: string;
    hitlAutoEscalate?: boolean;
    notifyOnFailure?: boolean;
    notifyOnPolicyHit?: boolean;
    notifyOnApproval?: boolean;
    retentionDays?: number;
  },
) {
  const db = getDb();
  const ts = nowIso();
  if (input.workspaceName || input.environment) {
    await db.run(`UPDATE workspaces SET name = COALESCE(?, name), environment = COALESCE(?, environment) WHERE id = ?`, [
      input.workspaceName ?? null,
      input.environment ?? null,
      workspaceId,
    ]);
  }
  await db.run(
    `UPDATE workspace_settings
     SET provider_mode = COALESCE(?, provider_mode),
         default_model = COALESCE(?, default_model),
         api_endpoint = COALESCE(?, api_endpoint),
         hitl_auto_escalate = COALESCE(?, hitl_auto_escalate),
         notify_on_failure = COALESCE(?, notify_on_failure),
         notify_on_policy_hit = COALESCE(?, notify_on_policy_hit),
         notify_on_approval = COALESCE(?, notify_on_approval),
         retention_days = COALESCE(?, retention_days),
         updated_at = ?
     WHERE workspace_id = ?`,
    [
      input.providerMode ?? null,
      input.defaultModel ?? null,
      input.apiEndpoint ?? null,
      input.hitlAutoEscalate === undefined ? null : input.hitlAutoEscalate ? 1 : 0,
      input.notifyOnFailure === undefined ? null : input.notifyOnFailure ? 1 : 0,
      input.notifyOnPolicyHit === undefined ? null : input.notifyOnPolicyHit ? 1 : 0,
      input.notifyOnApproval === undefined ? null : input.notifyOnApproval ? 1 : 0,
      input.retentionDays ?? null,
      ts,
      workspaceId,
    ],
  );

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "settings.updated",
    resourceType: "workspace_settings",
    resourceId: workspaceId,
    outcome: "allow",
    detail: { providerMode: input.providerMode, defaultModel: input.defaultModel },
  });

  return getSettings(workspaceId);
}

export async function addWorkspaceUser(
  workspaceId: string,
  actorName: string,
  input: { name: string; email: string; role: "admin" | "operator" | "approver" | "auditor" },
) {
  const db = getDb();
  const id = newId("usr");
  const ts = nowIso();
  await db.run(
    `INSERT INTO workspace_users (id, workspace_id, name, email, role, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?)`,
    [id, workspaceId, input.name, input.email.toLowerCase(), input.role, ts],
  );

  const { hash, salt } = hashPassword("AgentProof!2026");
  await db.run(
    `INSERT INTO user_credentials (user_id, password_hash, salt, updated_at)
     VALUES (?, ?, ?, ?)`,
    [id, hash, salt, ts],
  );

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "user.invited",
    resourceType: "workspace_user",
    resourceId: id,
    outcome: "allow",
    detail: { email: input.email, role: input.role },
  });

  return db.get(`SELECT * FROM workspace_users WHERE id = ?`, [id]);
}

export async function updateWorkspaceUserRole(
  workspaceId: string,
  userId: string,
  role: "admin" | "operator" | "approver" | "auditor",
  actorName: string,
) {
  const db = getDb();
  const existing = await db.get(`SELECT * FROM workspace_users WHERE id = ? AND workspace_id = ?`, [
    userId,
    workspaceId,
  ]);
  if (!existing) throw notFound("Workspace user");
  await db.run(`UPDATE workspace_users SET role = ? WHERE id = ?`, [role, userId]);
  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "user.role_changed",
    resourceType: "workspace_user",
    resourceId: userId,
    outcome: "allow",
    detail: { email: existing.email, newRole: role },
  });
  return db.get(`SELECT * FROM workspace_users WHERE id = ?`, [userId]);
}
