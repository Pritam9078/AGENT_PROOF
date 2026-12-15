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
const CACHE_TTL_MS = 2 * 60 * 1000;
const responseCache = new Map<string, { data: unknown; storedAt: number }>();
const inFlightGets = new Map<string, Promise<unknown>>();
let cachedHealth: { data: { status: string; runtimeMode: string }; at: number } | null = null;

function cacheKey(path: string, workspaceId = currentSession.workspaceId): string {
  return `${workspaceId}::${path}`;
}

export function getCachedApi<T>(path: string, workspaceId = currentSession.workspaceId): T | null {
  const entry = responseCache.get(cacheKey(path, workspaceId));
  if (!entry) return null;
  if (Date.now() - entry.storedAt > CACHE_TTL_MS) {
    responseCache.delete(cacheKey(path, workspaceId));
    return null;
  }
  return entry.data as T;
}

export function invalidateApiCache(): void {
  responseCache.clear();
  cachedHealth = null;
}

async function rawFetchJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers ?? {});
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = getStoredToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  headers.set("x-workspace-id", currentSession.workspaceId);

  const timeoutMs = path.startsWith("/auth/") ? 45_000 : 30_000;
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1${path}`, { ...init, headers, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error("Server took too long to respond (Render cold start). Please retry in a moment.");
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/")) {
      invalidateApiCache();
      setStoredToken(null);
      onUnauthorizedHandler?.();
    }
    throw new Error(data?.message ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  if (method !== "GET") {
    const res = await rawFetchJson<T>(path, init);
    invalidateApiCache();
    return res;
  }

  const key = cacheKey(path);
  const existingFlight = inFlightGets.get(key);
  if (existingFlight) {
    return existingFlight as Promise<T>;
  }

  const reqPromise = rawFetchJson<T>(path, init)
    .then((data) => {
      responseCache.set(key, { data, storedAt: Date.now() });
      return data;
    })
    .finally(() => {
      inFlightGets.delete(key);
    });
  inFlightGets.set(key, reqPromise);
  return reqPromise;
}

export function prefetchControlTower(isAdmin: boolean): void {
  const routes = [
    "/overview",
    "/agents",
    "/workflows",
    "/observability?",
    "/governance",
    "/approvals?status=all",
    "/analytics",
    "/evals",
    "/settings",
  ];
  if (isAdmin) routes.push("/admin/overview");
  // Stagger slightly so active route gets bandwidth first
  window.setTimeout(() => {
    for (const r of routes) {
      if (!getCachedApi(r)) {
        void apiRequest(r).catch(() => {});
      }
    }
  }, 150);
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
      invalidateApiCache();
      setStoredToken(null);
    }
  },
};

export async function apiHealth(): Promise<{ status: string; runtimeMode: string }> {
  if (cachedHealth && Date.now() - cachedHealth.at < 15_000) {
    return cachedHealth.data;
  }
  const res = await fetch(`${API_BASE}/api/health`);
  const data = (await res.json()) as { status: string; runtimeMode: string };
  cachedHealth = { data, at: Date.now() };
  return data;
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
  invalidateApiCache();
}
