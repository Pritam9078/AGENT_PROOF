import type { RoleName } from "@/types";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: RoleName;
  workspaceId: string;
}

export interface AuthResponse {
  token: string;
  expiresAt: string;
  user: AuthenticatedUser;
  capabilities: string[];
}

export interface OperatorSession {
  workspaceId: string;
  userName: string;
  userRole: RoleName;
}

const TOKEN_STORAGE_KEY = "ap_session_token";

let currentSession: OperatorSession = {
  workspaceId: "ws_core_ops",
  userName: "Pritam Das",
  userRole: "admin",
};

let onUnauthorizedHandler: (() => void) | null = null;

export function setOnUnauthorized(handler: (() => void) | null) {
  onUnauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

export function setApiSession(next: OperatorSession) {
  currentSession = next;
}

export function getApiSession(): OperatorSession {
  return currentSession;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers ?? {});
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = getStoredToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  headers.set("x-workspace-id", currentSession.workspaceId);

  const res = await fetch(`${API_BASE}/api/v1${path}`, { ...init, headers });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/")) {
      setStoredToken(null);
      onUnauthorizedHandler?.();
    }
    throw new Error(data?.message ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const authApi = {
  async login(input: { email: string; password: string; workspaceId?: string }): Promise<AuthResponse> {
    const res = await apiRequest<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    });
    setStoredToken(res.token);
    setApiSession({
      workspaceId: res.user.workspaceId,
      userName: res.user.name,
      userRole: res.user.role,
    });
    return res;
  },

  async register(input: { name: string; email: string; password: string; workspaceId?: string }): Promise<AuthResponse> {
    const res = await apiRequest<AuthResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
    setStoredToken(res.token);
    setApiSession({
      workspaceId: res.user.workspaceId,
      userName: res.user.name,
      userRole: res.user.role,
    });
    return res;
  },

  async me(): Promise<{ user: AuthenticatedUser; capabilities: string[] }> {
    return apiRequest<{ user: AuthenticatedUser; capabilities: string[] }>("/auth/me");
  },

  async logout(): Promise<void> {
    try {
      await apiRequest<{ ok: boolean }>("/auth/logout", { method: "POST" });
    } finally {
      setStoredToken(null);
    }
  },
};

export async function apiHealth(): Promise<{ status: string; runtimeMode: string }> {
  const res = await fetch(`${API_BASE}/api/health`);
  return res.json();
}
