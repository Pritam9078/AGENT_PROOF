import crypto from "node:crypto";
import { getDb } from "../database/client.js";
import { hashPassword, sha256, verifyPassword } from "../core/hash.js";
import { newId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { conflict, unauthorized } from "../core/errors.js";
import { ROLE_CAPABILITIES, type RoleName } from "../governance/capabilities.js";
import { appendAuditEvent } from "./governanceService.js";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export async function loginWithPassword(input: { email: string; password: string; workspaceId?: string }) {
  const db = getDb();
  const normalizedEmail = input.email.trim().toLowerCase();

  const users = await db.all(
    `SELECT * FROM workspace_users WHERE email = ? ORDER BY created_at ASC`,
    [normalizedEmail],
  );
  const user =
    (input.workspaceId ? users.find((u) => u.workspace_id === input.workspaceId) : undefined) ?? users[0];

  if (!user || user.status !== "active") {
    // Timing-safe dummy work so invalid emails do not bypass scrypt latency
    hashPassword("dummy-password-check");
    throw unauthorized("Invalid email or password.");
  }

  const cred = await db.get(`SELECT * FROM user_credentials WHERE user_id = ?`, [user.id]);
  if (!cred || !verifyPassword(input.password, cred.password_hash, cred.salt)) {
    throw unauthorized("Invalid email or password.");
  }

  const rawToken = `ap_tok_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const sessionId = newId("ses");

  await db.run(
    `INSERT INTO auth_sessions (id, token_hash, user_id, workspace_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [sessionId, tokenHash, user.id, user.workspace_id, expiresAt, nowIso()],
  );

  await appendAuditEvent({
    workspaceId: user.workspace_id,
    actorType: "user",
    actorName: user.name,
    action: "auth.login",
    resourceType: "session",
    resourceId: sessionId,
    outcome: "allow",
    detail: { email: user.email, role: user.role },
  });

  return {
    token: rawToken,
    expiresAt,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role as RoleName,
      workspaceId: user.workspace_id,
    },
    capabilities: ROLE_CAPABILITIES[user.role as RoleName] ?? [],
  };
}

export async function registerOperator(input: {
  name: string;
  email: string;
  password: string;
  workspaceId?: string;
}) {
  const db = getDb();
  const wsId = input.workspaceId || "ws_core_ops";
  const normalizedEmail = input.email.trim().toLowerCase();

  const existing = await db.get(
    `SELECT id FROM workspace_users WHERE workspace_id = ? AND email = ?`,
    [wsId, normalizedEmail],
  );
  if (existing) {
    throw conflict("An operator with this email already exists in the workspace.");
  }

  const userId = newId("usr");
  const ts = nowIso();
  await db.run(
    `INSERT INTO workspace_users (id, workspace_id, name, email, role, status, created_at)
     VALUES (?, ?, ?, ?, 'operator', 'active', ?)`,
    [userId, wsId, input.name.trim(), normalizedEmail, ts],
  );

  const { hash, salt } = hashPassword(input.password);
  await db.run(
    `INSERT INTO user_credentials (user_id, password_hash, salt, updated_at) VALUES (?, ?, ?, ?)`,
    [userId, hash, salt, ts],
  );

  await appendAuditEvent({
    workspaceId: wsId,
    actorType: "user",
    actorName: input.name.trim(),
    action: "auth.registered",
    resourceType: "workspace_user",
    resourceId: userId,
    outcome: "allow",
    detail: { email: normalizedEmail, role: "operator" },
  });

  return loginWithPassword({ email: normalizedEmail, password: input.password, workspaceId: wsId });
}

export async function resolveSessionToken(rawToken: string) {
  const db = getDb();
  const tokenHash = sha256(rawToken);
  const row = await db.get(
    `SELECT s.id AS session_id, s.expires_at, s.workspace_id, u.id AS user_id, u.name, u.email, u.role, u.status
     FROM auth_sessions s
     JOIN workspace_users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash],
  );
  if (!row || row.status !== "active") return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.run(`DELETE FROM auth_sessions WHERE id = ?`, [row.session_id]);
    return null;
  }
  return {
    sessionId: row.session_id,
    userId: row.user_id,
    name: row.name,
    email: row.email,
    role: row.role as RoleName,
    workspaceId: row.workspace_id,
    capabilities: ROLE_CAPABILITIES[row.role as RoleName] ?? [],
  };
}

export async function resolveWorkspaceMembership(email: string, workspaceId: string) {
  const db = getDb();
  const row = await db.get(
    `SELECT id, role, status FROM workspace_users WHERE workspace_id = ? AND email = ? AND status = 'active'`,
    [workspaceId, email.trim().toLowerCase()],
  );
  if (!row) return null;
  return { id: String(row.id), role: row.role as RoleName };
}

export async function changeOwnPassword(input: {
  userId: string;
  workspaceId: string;
  userName: string;
  currentPassword: string;
  newPassword: string;
}) {
  const db = getDb();
  const cred = await db.get(`SELECT * FROM user_credentials WHERE user_id = ?`, [input.userId]);
  if (!cred || !verifyPassword(input.currentPassword, cred.password_hash, cred.salt)) {
    throw unauthorized("Current password is incorrect.");
  }

  const { hash, salt } = hashPassword(input.newPassword);
  await db.run(`UPDATE user_credentials SET password_hash = ?, salt = ?, updated_at = ? WHERE user_id = ?`, [
    hash,
    salt,
    nowIso(),
    input.userId,
  ]);

  await appendAuditEvent({
    workspaceId: input.workspaceId,
    actorType: "user",
    actorName: input.userName,
    action: "auth.password_changed",
    resourceType: "workspace_user",
    resourceId: input.userId,
    outcome: "allow",
  });

  return { ok: true };
}

export async function logoutSession(rawToken: string) {
  const db = getDb();
  const resolved = await resolveSessionToken(rawToken);
  await db.run(`DELETE FROM auth_sessions WHERE token_hash = ?`, [sha256(rawToken)]);
  if (resolved) {
    await appendAuditEvent({
      workspaceId: resolved.workspaceId,
      actorType: "user",
      actorName: resolved.name,
      action: "auth.logout",
      resourceType: "session",
      resourceId: resolved.sessionId,
      outcome: "info",
    });
  }
}
