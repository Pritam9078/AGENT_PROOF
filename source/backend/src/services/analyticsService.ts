import { getDb } from "../database/client.js";
import { listAgents } from "./agentService.js";

export async function getOverviewMetrics(workspaceId: string) {
  const db = getDb();
  const [agents, runs, pendingRow, alertRow, recentActivity, traces] = await Promise.all([
    listAgents(workspaceId),
    db.all(`SELECT status, duration_ms, total_tokens, estimated_cost FROM workflow_runs WHERE workspace_id = ?`, [workspaceId]),
    db.get(`SELECT COUNT(*) AS cnt FROM approvals WHERE workspace_id = ? AND status = 'pending'`, [workspaceId]),
    db.get(`SELECT COUNT(*) AS cnt FROM policy_alerts WHERE workspace_id = ? AND status = 'open'`, [workspaceId]),
    db.all(`SELECT * FROM execution_logs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 8`, [workspaceId]),
    db.all(`SELECT workflow_name, total_tokens, latency_ms, cost_usd FROM telemetry_traces WHERE workspace_id = ? ORDER BY started_at ASC LIMIT 12`, [
      workspaceId,
    ]),
  ]);

  const activeAgents = agents.filter((a) => a.status === "active").length;
  const runningWorkflows = runs.filter((r) => r.status === "running" || r.status === "awaiting_approval").length;
  const failedExecutions = runs.filter((r) => r.status === "failed" || r.status === "cancelled").length;
  const completedRuns = runs.filter((r) => r.status === "completed");
  const avgLatencyMs = runs.length
    ? Math.round(runs.reduce((s, r) => s + Number(r.duration_ms || 0), 0) / runs.length)
    : 0;
  const totalTokens = runs.reduce((s, r) => s + Number(r.total_tokens || 0), 0);
  const totalCostUsd = Number(runs.reduce((s, r) => s + Number(r.estimated_cost || 0), 0).toFixed(4));

  const executionSeries = traces.map((t, idx) => ({
    label: `#${idx + 1} ${String(t.workflow_name).slice(0, 12)}`,
    tokens: Number(t.total_tokens),
    latencyMs: Number(t.latency_ms),
    costUsd: Number((Number(t.cost_usd) * 1000).toFixed(2)),
  }));

  return {
    kpis: {
      totalAgents: agents.length,
      activeAgents,
      runningWorkflows,
      totalRuns: runs.length,
      completedRuns: completedRuns.length,
      failedExecutions,
      pendingApprovals: Number(pendingRow?.cnt ?? 0),
      openAlerts: Number(alertRow?.cnt ?? 0),
      avgLatencyMs,
      totalTokens,
      totalCostUsd,
    },
    agents: agents.slice(0, 6),
    recentActivity,
    executionSeries,
  };
}

export async function getAnalyticsReport(workspaceId: string) {
  const db = getDb();
  const [agents, runs, steps] = await Promise.all([
    listAgents(workspaceId),
    db.all(`SELECT workflow_name, status, total_tokens, estimated_cost FROM workflow_runs WHERE workspace_id = ? ORDER BY started_at ASC`, [
      workspaceId,
    ]),
    db.all(`SELECT id, agent_id, agent_name, tool_name, status, tokens_used, cost_usd, error_message, started_at, completed_at FROM workflow_steps WHERE workspace_id = ?`, [
      workspaceId,
    ]),
  ]);

  const totalRuns = runs.length;
  const completed = runs.filter((r) => r.status === "completed").length;
  const failed = runs.filter((r) => r.status === "failed").length;
  const cancelled = runs.filter((r) => r.status === "cancelled").length;
  const awaiting = runs.filter((r) => r.status === "awaiting_approval").length;
  const successRate = totalRuns ? Number(((completed / totalRuns) * 100).toFixed(1)) : 100;

  const agentPerformance = agents.map((a) => {
    const agSteps = steps.filter((s) => s.agent_id === a.id);
    const tokens = agSteps.reduce((sum, s) => sum + Number(s.tokens_used || 0), 0);
    const cost = Number(agSteps.reduce((sum, s) => sum + Number(s.cost_usd || 0), 0).toFixed(4));
    const failures = agSteps.filter((s) => s.status === "failed" || s.status === "blocked").length;
    return {
      id: a.id,
      name: a.name,
      roleTitle: a.roleTitle,
      modelName: a.modelName,
      totalRuns: a.totalRuns,
      avgLatencyMs: a.avgLatencyMs,
      successRate: a.successRate,
      tokens,
      costUsd: cost,
      failures,
    };
  });

  const costByModelMap = new Map<string, { model: string; tokens: number; costUsd: number; calls: number }>();
  for (const a of agentPerformance) {
    const cur = costByModelMap.get(a.modelName) ?? { model: a.modelName, tokens: 0, costUsd: 0, calls: 0 };
    cur.tokens += a.tokens;
    cur.costUsd = Number((cur.costUsd + a.costUsd).toFixed(4));
    cur.calls += a.totalRuns;
    costByModelMap.set(a.modelName, cur);
  }

  const failureBreakdown = steps
    .filter((s) => s.status === "failed" || s.status === "blocked")
    .map((s) => ({
      id: s.id,
      agentName: s.agent_name,
      toolName: s.tool_name,
      status: s.status,
      reason: s.error_message || "Policy or runtime error",
      at: s.completed_at || s.started_at,
    }));

  const tokenTrend = runs.slice(-10).map((r, i) => ({
    run: `Run ${i + 1}`,
    workflow: r.workflow_name,
    tokens: Number(r.total_tokens || 0),
    costMillidollars: Number((Number(r.estimated_cost || 0) * 1000).toFixed(2)),
    latencyMs: Number(r.duration_ms || 0),
  }));

  return {
    summary: {
      totalRuns,
      completed,
      failed,
      cancelled,
      awaiting,
      successRate,
      totalTokens: runs.reduce((s, r) => s + Number(r.total_tokens || 0), 0),
      totalCostUsd: Number(runs.reduce((s, r) => s + Number(r.estimated_cost || 0), 0).toFixed(4)),
    },
    agentPerformance,
    costByModel: [...costByModelMap.values()],
    failureBreakdown,
    tokenTrend,
  };
}
