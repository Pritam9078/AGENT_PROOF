import type { RoleName } from "@/types";

export interface OperatorSession {
  workspaceId: string;
  userName: string;
  userRole: RoleName;
}

let currentSession: OperatorSession = {
  workspaceId: "ws_core_ops",
  userName: "Pritam Das",
  userRole: "admin",
};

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
  headers.set("x-workspace-id", currentSession.workspaceId);
  headers.set("x-operator-role", currentSession.userRole);
  headers.set("x-operator-name", currentSession.userName);

  const res = await fetch(`${API_BASE}/api/v1${path}`, { ...init, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(data?.message ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export async function apiHealth(): Promise<{ status: string; runtimeMode: string }> {
  const res = await fetch(`${API_BASE}/api/health`);
  return res.json();
}
