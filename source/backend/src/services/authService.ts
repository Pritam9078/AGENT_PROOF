import crypto from "node:crypto";
import { getDb } from "../database/client.js";
import {
  hashPasswordAsync,
  sha256,
  verifyPasswordAsync,
} from "../core/hash.js";
import { newId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { conflict, unauthorized } from "../core/errors.js";
import { ROLE_CAPABILITIES, type RoleName } from "../governance/capabilities.js";
import { env } from "../config/env.js";
import { appendAuditEvent } from "./governanceService.js";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const AUTH_CACHE_TTL_MS = 30 * 1000;

interface CachedSession {
  sessionId: string;
  userId: string;
  name: string;
  email: string;
  role: RoleName;
  workspaceId: string;
  capabilities: string[];
  sessionExpiresAtMs: number;
  cachedUntilMs: number;
}

const sessionCache = new Map<string, CachedSession>();
const membershipCache = new Map<string, { value: { id: string; role: RoleName }; cachedUntilMs: number }>();

export function invalidateAuthCaches(opts?: { tokenHash?: string; userId?: string; email?: string }): void {
  if (!opts) {
    sessionCache.clear();
    membershipCache.clear();
    return;
  }
  if (opts.tokenHash) {
    sessionCache.delete(opts.tokenHash);
  }
  if (opts.userId) {
    for (const [k, v] of sessionCache.entries()) {
      if (v.userId === opts.userId) sessionCache.delete(k);
    }
  }
  if (opts.email) {
    const norm = opts.email.trim().toLowerCase();
    for (const [k, v] of sessionCache.entries()) {
      if (v.email.toLowerCase() === norm) sessionCache.delete(k);
    }
    for (const k of membershipCache.keys()) {
      if (k.startsWith(`${norm}::`)) membershipCache.delete(k);
    }
  }
}

export async function loginWithPassword(input: { email: string; password: string; workspaceId?: string }) {
  const db = getDb();
  const normalizedEmail = input.email.trim().toLowerCase();

  const users = await db.all(
    `SELECT u.*, c.password_hash, c.salt
     FROM workspace_users u
     LEFT JOIN user_credentials c ON c.user_id = u.id
     WHERE u.email = ?
     ORDER BY u.created_at ASC`,
    [normalizedEmail],
  );
  const user =
    (input.workspaceId ? users.find((u) => u.workspace_id === input.workspaceId) : undefined) ?? users[0];

  if (!user || user.status !== "active" || !user.password_hash || !user.salt) {
    // Timing-safe dummy work so invalid emails do not bypass scrypt latency
    await hashPasswordAsync("dummy-password-check");
    throw unauthorized("Invalid email or password.");
  }

  const validPassword = await verifyPasswordAsync(input.password, user.password_hash, user.salt);
  if (!validPassword) {
    throw unauthorized("Invalid email or password.");
  }

  const rawToken = `ap_tok_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = sha256(rawToken);
  const expiresAtMs = Date.now() + SESSION_TTL_MS;
  const expiresAt = new Date(expiresAtMs).toISOString();
  const sessionId = newId("ses");

  await db.run(
    `INSERT INTO auth_sessions (id, token_hash, user_id, workspace_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [sessionId, tokenHash, user.id, user.workspace_id, expiresAt, nowIso()],
  );

  const role = user.role as RoleName;
  const capabilities = ROLE_CAPABILITIES[role] ?? [];

  if (env.NODE_ENV !== "test") {
    const now = Date.now();
    if (sessionCache.size > 500) sessionCache.clear();
    sessionCache.set(tokenHash, {
      sessionId,
      userId: user.id,
      name: user.name,
      email: user.email,
      role,
      workspaceId: user.workspace_id,
      capabilities,
      sessionExpiresAtMs: expiresAtMs,
      cachedUntilMs: now + AUTH_CACHE_TTL_MS,
    });
    if (membershipCache.size > 500) membershipCache.clear();
    membershipCache.set(`${normalizedEmail}::${user.workspace_id}`, {
      value: { id: String(user.id), role },
      cachedUntilMs: now + AUTH_CACHE_TTL_MS,
    });
  }

  const auditPromise = appendAuditEvent({
    workspaceId: user.workspace_id,
    actorType: "user",
    actorName: user.name,
    action: "auth.login",
    resourceType: "session",
    resourceId: sessionId,
    outcome: "allow",
    detail: { email: user.email, role: user.role },
  });
  if (env.NODE_ENV === "test") {
    await auditPromise;
  } else {
    void auditPromise.catch(() => {});
  }

  return {
    token: rawToken,
    expiresAt,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role,
      workspaceId: user.workspace_id,
    },
    capabilities,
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

  const { hash, salt } = await hashPasswordAsync(input.password);
  await db.run(
    `INSERT INTO user_credentials (user_id, password_hash, salt, updated_at) VALUES (?, ?, ?, ?)`,
    [userId, hash, salt, ts],
  );

  const regAudit = appendAuditEvent({
    workspaceId: wsId,
    actorType: "user",
    actorName: input.name.trim(),
    action: "auth.registered",
    resourceType: "workspace_user",
    resourceId: userId,
    outcome: "allow",
    detail: { email: normalizedEmail, role: "operator" },
  });
  if (env.NODE_ENV === "test") {
    await regAudit;
  } else {
    void regAudit.catch(() => {});
  }

  return loginWithPassword({ email: normalizedEmail, password: input.password, workspaceId: wsId });
}

export async function resolveSessionToken(rawToken: string) {
  const tokenHash = sha256(rawToken);
  const now = Date.now();
  if (env.NODE_ENV !== "test") {
    const cached = sessionCache.get(tokenHash);
    if (cached && cached.cachedUntilMs > now && cached.sessionExpiresAtMs > now) {
      return {
        sessionId: cached.sessionId,
        userId: cached.userId,
        name: cached.name,
        email: cached.email,
        role: cached.role,
        workspaceId: cached.workspaceId,
        capabilities: cached.capabilities,
      };
    }
  }

  const db = getDb();
  const row = await db.get(
    `SELECT s.id AS session_id, s.expires_at, s.workspace_id, u.id AS user_id, u.name, u.email, u.role, u.status
     FROM auth_sessions s
     JOIN workspace_users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash],
  );
  if (!row || row.status !== "active") {
    sessionCache.delete(tokenHash);
    return null;
  }
  const sessionExpiresAtMs = new Date(row.expires_at).getTime();
  if (sessionExpiresAtMs < now) {
    sessionCache.delete(tokenHash);
    await db.run(`DELETE FROM auth_sessions WHERE id = ?`, [row.session_id]);
    return null;
  }
  const resolved = {
    sessionId: row.session_id,
    userId: row.user_id,
    name: row.name,
    email: row.email,
    role: row.role as RoleName,
    workspaceId: row.workspace_id,
    capabilities: ROLE_CAPABILITIES[row.role as RoleName] ?? [],
  };
  if (env.NODE_ENV !== "test") {
    if (sessionCache.size > 500) sessionCache.clear();
    sessionCache.set(tokenHash, {
      ...resolved,
      sessionExpiresAtMs,
      cachedUntilMs: now + AUTH_CACHE_TTL_MS,
    });
  }
  return resolved;
}

export async function resolveWorkspaceMembership(email: string, workspaceId: string) {
  const normEmail = email.trim().toLowerCase();
  const cacheKey = `${normEmail}::${workspaceId}`;
  const now = Date.now();
  if (env.NODE_ENV !== "test") {
    const cached = membershipCache.get(cacheKey);
    if (cached && cached.cachedUntilMs > now) {
      return cached.value;
    }
  }

  const db = getDb();
  const row = await db.get(
    `SELECT id, role, status FROM workspace_users WHERE workspace_id = ? AND email = ? AND status = 'active'`,
    [workspaceId, normEmail],
  );
  if (!row) return null;
  const value = { id: String(row.id), role: row.role as RoleName };
  if (env.NODE_ENV !== "test") {
    if (membershipCache.size > 500) membershipCache.clear();
    membershipCache.set(cacheKey, { value, cachedUntilMs: now + AUTH_CACHE_TTL_MS });
  }
  return value;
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
  if (!cred || !(await verifyPasswordAsync(input.currentPassword, cred.password_hash, cred.salt))) {
    throw unauthorized("Current password is incorrect.");
  }

  const { hash, salt } = await hashPasswordAsync(input.newPassword);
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
  const tokenHash = sha256(rawToken);
  const resolved = await resolveSessionToken(rawToken);
  invalidateAuthCaches({ tokenHash });
  await db.run(`DELETE FROM auth_sessions WHERE token_hash = ?`, [tokenHash]);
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
