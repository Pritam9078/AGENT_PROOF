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

  async changePassword(input: { currentPassword: string; newPassword: string }): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(input),
    });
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

export async function publicGuardrailScan(prompt: string): Promise<{
  verdict: "clean" | "flagged" | "blocked";
  riskLevel: string;
  summary: string;
  findings: Array<{ category: string; rule: string; severity: string; matchedSnippet: string }>;
}> {
  const res = await fetch(`${API_BASE}/api/v1/public/guardrail-scan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt }),
  });
  return res.json();
}

export async function apiDownload(path: string, filename: string): Promise<void> {
  const headers = new Headers();
  const token = getStoredToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  headers.set("x-workspace-id", currentSession.workspaceId);

  const res = await fetch(`${API_BASE}/api/v1${path}`, { headers });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function apiStreamPost(
  path: string,
  body: unknown,
  onEvent: (event: string, data: any) => void,
): Promise<void> {
  const headers = new Headers({ "Content-Type": "application/json" });
  const token = getStoredToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  headers.set("x-workspace-id", currentSession.workspaceId);

  const res = await fetch(`${API_BASE}/api/v1${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body) {
    const txt = await res.text();
    let msg = `Stream failed (${res.status})`;
    try {
      const parsed = JSON.parse(txt);
      if (parsed?.message) msg = parsed.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      let evtName = "message";
      const dataLines: string[] = [];
      for (const line of frame.split("\n")) {
        if (line.startsWith("event:")) evtName = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (dataLines.length > 0) {
        try {
          onEvent(evtName, JSON.parse(dataLines.join("\n")));
        } catch {
          onEvent(evtName, dataLines.join("\n"));
        }
      }
    }
  }
}
