import { getDb } from "../database/client.js";
import { newId } from "../core/ids.js";
import { nowIso } from "../core/time.js";

export async function recordLog(params: {
  workspaceId: string;
  traceId: string;
  runId?: string | null;
  agentName: string;
  level?: "info" | "warn" | "error";
  eventType: string;
  message: string;
  meta?: Record<string, unknown>;
  createdAt?: string;
}): Promise<void> {
  const db = getDb();
  await db.run(
    `INSERT INTO execution_logs (id, workspace_id, trace_id, run_id, agent_name, level, event_type, message, meta_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId("log"),
      params.workspaceId,
      params.traceId,
      params.runId ?? null,
      params.agentName,
      params.level ?? "info",
      params.eventType,
      params.message,
      JSON.stringify(params.meta ?? {}),
      params.createdAt ?? nowIso(),
    ],
  );
}

export async function upsertTrace(params: {
  traceId: string;
  workspaceId: string;
  runId?: string | null;
  workflowName: string;
  primaryAgent: string;
  status: "ok" | "error" | "awaiting_approval";
  totalTokens: number;
  costUsd: number;
  latencyMs: number;
  runtimeMode: string;
  startedAt?: string;
}): Promise<void> {
  const db = getDb();
  const existing = await db.get("SELECT id FROM telemetry_traces WHERE trace_id = ?", [params.traceId]);
  if (existing) {
    await db.run(
      `UPDATE telemetry_traces
       SET status = ?, total_tokens = ?, cost_usd = ?, latency_ms = ?
       WHERE trace_id = ?`,
      [params.status, params.totalTokens, params.costUsd, params.latencyMs, params.traceId],
    );
  } else {
    await db.run(
      `INSERT INTO telemetry_traces (id, trace_id, workspace_id, run_id, workflow_name, primary_agent, status, total_tokens, cost_usd, latency_ms, runtime_mode, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId("tr"),
        params.traceId,
        params.workspaceId,
        params.runId ?? null,
        params.workflowName,
        params.primaryAgent,
        params.status,
        params.totalTokens,
        params.costUsd,
        params.latencyMs,
        params.runtimeMode,
        params.startedAt ?? nowIso(),
      ],
    );
  }
}

export async function recordSpan(params: {
  traceId: string;
  workspaceId: string;
  agentId: string;
  agentName: string;
  spanName: string;
  status: "ok" | "error" | "paused";
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  latencyMs: number;
  detail?: Record<string, unknown>;
  startedAt?: string;
}): Promise<void> {
  const db = getDb();
  await db.run(
    `INSERT INTO telemetry_spans (id, trace_id, workspace_id, agent_id, agent_name, span_name, status, tokens_in, tokens_out, cost_usd, latency_ms, detail_json, started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId("spn"),
      params.traceId,
      params.workspaceId,
      params.agentId,
      params.agentName,
      params.spanName,
      params.status,
      params.tokensIn,
      params.tokensOut,
      params.costUsd,
      params.latencyMs,
      JSON.stringify(params.detail ?? {}),
      params.startedAt ?? nowIso(),
    ],
  );
}

export async function listTraces(workspaceId: string, limit = 25) {
  const db = getDb();
  const traces = await db.all(
    `SELECT * FROM telemetry_traces WHERE workspace_id = ? ORDER BY started_at DESC LIMIT ?`,
    [workspaceId, limit],
  );
  if (traces.length === 0) return [];

  const traceIds = traces.map((t) => String(t.trace_id));
  const placeholders = traceIds.map(() => "?").join(", ");
  const allSpans = await db.all(
    `SELECT * FROM telemetry_spans WHERE trace_id IN (${placeholders}) ORDER BY started_at ASC`,
    traceIds,
  );

  const spansByTrace = new Map<string, any[]>();
  for (const s of allSpans) {
    const parsed = { ...s, detail: JSON.parse(s.detail_json || "{}") };
    const list = spansByTrace.get(s.trace_id);
    if (list) list.push(parsed);
    else spansByTrace.set(s.trace_id, [parsed]);
  }

  return traces.map((t) => ({
    ...t,
    spans: spansByTrace.get(t.trace_id) ?? [],
  }));
}

export async function listLogs(workspaceId: string, opts: { level?: string; search?: string; limit?: number } = {}) {
  const db = getDb();
  const rows = await db.all(
    `SELECT * FROM execution_logs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?`,
    [workspaceId, opts.limit ?? 100],
  );

  return rows
    .filter((r) => {
      if (opts.level && opts.level !== "all" && r.level !== opts.level) return false;
      if (opts.search) {
        const q = opts.search.toLowerCase();
        return (
          r.message.toLowerCase().includes(q) ||
          r.agent_name.toLowerCase().includes(q) ||
          r.event_type.toLowerCase().includes(q) ||
          r.trace_id.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .map((r) => ({ ...r, meta: JSON.parse(r.meta_json || "{}") }));
}
