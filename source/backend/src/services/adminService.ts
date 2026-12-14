import { getDb } from "../database/client.js";
import { hashPassword } from "../core/hash.js";
import { newId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { badRequest, conflict, notFound } from "../core/errors.js";
import { env, effectiveProviderMode } from "../config/env.js";
import { appendAuditEvent, verifyAuditChain } from "./governanceService.js";
import { invalidateAuthCaches } from "./authService.js";
import { getWebhookConfig } from "./webhookService.js";

export async function getAdminOverview(workspaceId: string) {
  const db = getDb();
  const [sessions, workspaces, users, webhook, auditChain] = await Promise.all([
    db.all(
      `SELECT s.id, s.user_id, s.workspace_id, s.expires_at, s.created_at,
              u.name AS user_name, u.email AS user_email, u.role AS user_role, u.status AS user_status
       FROM auth_sessions s
       JOIN workspace_users u ON u.id = s.user_id
       ORDER BY s.created_at DESC
       LIMIT 60`,
    ),
    db.all(`SELECT * FROM workspaces ORDER BY created_at ASC`),
    db.all(`SELECT * FROM workspace_users WHERE workspace_id = ? ORDER BY created_at ASC`, [workspaceId]),
    getWebhookConfig(workspaceId),
    verifyAuditChain(workspaceId),
  ]);

  return {
    sessions,
    workspaces,
    users,
    webhook,
    system: {
      databaseKind: db.kind,
      runtimeMode: effectiveProviderMode(),
      groqConfigured: Boolean(env.GROQ_API_KEY),
      defaultModel: env.LLM_DEFAULT_MODEL,
      auditChainValid: auditChain.valid,
      auditRecordCount: auditChain.checkedCount,
    },
  };
}

export async function revokeAuthSession(workspaceId: string, sessionId: string, actorName: string) {
  const db = getDb();
  const existing = await db.get(`SELECT * FROM auth_sessions WHERE id = ?`, [sessionId]);
  if (!existing) throw notFound("Session");
  await db.run(`DELETE FROM auth_sessions WHERE id = ?`, [sessionId]);
  invalidateAuthCaches({ tokenHash: String(existing.token_hash ?? ""), userId: String(existing.user_id ?? "") });

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "admin.session_revoked",
    resourceType: "session",
    resourceId: sessionId,
    outcome: "allow",
    detail: { revokedUserId: existing.user_id },
  });

  return { revoked: true, sessionId };
}

export async function setWorkspaceUserStatus(
  workspaceId: string,
  userId: string,
  status: "active" | "suspended",
  currentActorUserId: string,
  actorName: string,
) {
  if (userId === currentActorUserId && status === "suspended") {
    throw badRequest("You cannot suspend your own active admin account.");
  }
  const db = getDb();
  const existing = await db.get(`SELECT * FROM workspace_users WHERE id = ? AND workspace_id = ?`, [
    userId,
    workspaceId,
  ]);
  if (!existing) throw notFound("Workspace user");

  await db.run(`UPDATE workspace_users SET status = ? WHERE id = ?`, [status, userId]);
  if (status === "suspended") {
    await db.run(`DELETE FROM auth_sessions WHERE user_id = ?`, [userId]);
  }
  invalidateAuthCaches({ userId, email: String(existing.email ?? "") });

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "admin.user_status_changed",
    resourceType: "workspace_user",
    resourceId: userId,
    outcome: "allow",
    detail: { email: existing.email, status },
  });

  return db.get(`SELECT * FROM workspace_users WHERE id = ?`, [userId]);
}

export async function adminResetUserPassword(
  workspaceId: string,
  userId: string,
  newPassword: string,
  actorName: string,
) {
  const db = getDb();
  const existing = await db.get(`SELECT * FROM workspace_users WHERE id = ? AND workspace_id = ?`, [
    userId,
    workspaceId,
  ]);
  if (!existing) throw notFound("Workspace user");

  const { hash, salt } = hashPassword(newPassword);
  const ts = nowIso();
  const hasCred = await db.get(`SELECT user_id FROM user_credentials WHERE user_id = ?`, [userId]);
  if (hasCred) {
    await db.run(`UPDATE user_credentials SET password_hash = ?, salt = ?, updated_at = ? WHERE user_id = ?`, [
      hash,
      salt,
      ts,
      userId,
    ]);
  } else {
    await db.run(`INSERT INTO user_credentials (user_id, password_hash, salt, updated_at) VALUES (?, ?, ?, ?)`, [
      userId,
      hash,
      salt,
      ts,
    ]);
  }
  await db.run(`DELETE FROM auth_sessions WHERE user_id = ?`, [userId]);

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "admin.password_reset",
    resourceType: "workspace_user",
    resourceId: userId,
    outcome: "allow",
    detail: { email: existing.email },
  });

  return { ok: true, userId };
}

export async function createNewWorkspace(
  actor: { userId: string; userName: string; userEmail: string },
  currentWorkspaceId: string,
  input: { name: string; environment: "production" | "staging" | "development" },
) {
  const db = getDb();
  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  if (!slug) throw badRequest("Invalid workspace name");

  const dup = await db.get(`SELECT id FROM workspaces WHERE slug = ?`, [slug]);
  if (dup) throw conflict(`Workspace with slug "${slug}" already exists.`);

  const wsId = newId("ws");
  const ts = nowIso();
  await db.run(`INSERT INTO workspaces (id, name, slug, environment, created_at) VALUES (?, ?, ?, ?, ?)`, [
    wsId,
    input.name,
    slug,
    input.environment,
    ts,
  ]);

  const initialMode = effectiveProviderMode();
  await db.run(
    `INSERT INTO workspace_settings (workspace_id, provider_mode, default_model, api_endpoint, hitl_auto_escalate, notify_on_failure, notify_on_policy_hit, notify_on_approval, retention_days, updated_at)
     VALUES (?, ?, ?, 'https://api.groq.com/openai/v1', 1, 1, 1, 1, 90, ?)`,
    [wsId, initialMode, env.LLM_DEFAULT_MODEL, ts],
  );

  // Provision admin membership in the new workspace + a starter agent
  const adminUsrId = newId("usr");
  await db.run(
    `INSERT INTO workspace_users (id, workspace_id, name, email, role, status, created_at)
     VALUES (?, ?, ?, ?, 'admin', 'active', ?)`,
    [adminUsrId, wsId, actor.userName, actor.userEmail || "pritam@agentproof.dev", ts],
  );

  await appendAuditEvent({
    workspaceId: currentWorkspaceId,
    actorType: "user",
    actorName: actor.userName,
    action: "admin.workspace_created",
    resourceType: "workspace",
    resourceId: wsId,
    outcome: "allow",
    detail: { name: input.name, slug, environment: input.environment },
  });

  return db.get(`SELECT * FROM workspaces WHERE id = ?`, [wsId]);
}

export async function exportAuditBundle(workspaceId: string) {
  const db = getDb();
  const [workspace, chainStatus, records] = await Promise.all([
    db.get(`SELECT * FROM workspaces WHERE id = ?`, [workspaceId]),
    verifyAuditChain(workspaceId, { includeFullPqc: true }),
    db.all(`SELECT * FROM audit_logs WHERE workspace_id = ? ORDER BY seq ASC`, [workspaceId]),
  ]);

  return {
    certificate: {
      platform: "AgentProof Control Tower",
      cryptographyStandard: "SHA-256 + SHA3-512 + NIST FIPS 203 (ML-KEM-768) + NIST FIPS 204 (ML-DSA-65)",
      workspaceId,
      workspaceName: workspace?.name ?? workspaceId,
      environment: workspace?.environment ?? "production",
      exportedAt: nowIso(),
      chainIntegrity: chainStatus,
      totalRecords: records.length,
    },
    records: records.map((r) => ({
      seq: r.seq,
      id: r.id,
      actorType: r.actor_type,
      actorName: r.actor_name,
      action: r.action,
      resourceType: r.resource_type,
      resourceId: r.resource_id,
      outcome: r.outcome,
      prevHash: r.prev_hash,
      eventHash: r.event_hash,
      createdAt: r.created_at,
      detail: JSON.parse(r.detail_json || "{}"),
    })),
  };
}
