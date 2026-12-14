import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, Bot, GitBranch } from "lucide-react";
import {
  ErrorState,
  fmtTime,
  LoadingState,
  PageHeader,
  PillButton,
  SectionHeading,
  StatCard,
  StatusBadge,
} from "@/components/ap/Kit";
import { DataTable, type Column } from "@/components/ap/DataTable";
import { apiRequest, getCachedApi } from "@/services/api";
import type { AgentItem } from "@/types";
import type { NavKey } from "@/layouts/ControlTowerLayout";

interface OverviewResponse {
  kpis: {
    totalAgents: number;
    activeAgents: number;
    runningWorkflows: number;
    totalRuns: number;
    completedRuns: number;
    failedExecutions: number;
    pendingApprovals: number;
    openAlerts: number;
    avgLatencyMs: number;
    totalTokens: number;
    totalCostUsd: number;
  };
  agents: AgentItem[];
  recentActivity: Array<{
    id: string;
    trace_id: string;
    agent_name: string;
    level: string;
    event_type: string;
    message: string;
    created_at: string;
  }>;
  executionSeries: Array<{
    label: string;
    tokens: number;
    latencyMs: number;
    costUsd: number;
  }>;
}

export function OverviewPage({
  workspaceId,
  onNavigate,
}: {
  workspaceId: string;
  onNavigate: (k: NavKey) => void;
}) {
  const initialCached = getCachedApi<OverviewResponse>("/overview", workspaceId);
  const [data, setData] = useState<OverviewResponse | null>(initialCached);
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    const cached = getCachedApi<OverviewResponse>("/overview", workspaceId);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    apiRequest<OverviewResponse>("/overview")
      .then(setData)
      .catch((e) => {
        if (!getCachedApi("/overview", workspaceId)) setError(e.message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [workspaceId]);

  if (loading) return <LoadingState label="Loading Agent Control Tower overview…" />;
  if (error || !data) {
    return <ErrorState title="Could not load overview" description={error ?? "Unknown error"} retry={load} />;
  }

  const { kpis } = data;

  const agentCols: Column<AgentItem>[] = [
    {
      key: "name",
      header: "Agent",
      cell: (a) => (
        <div>
          <div className="font-medium text-foreground">{a.name}</div>
          <div className="text-xs text-muted-foreground">{a.roleTitle}</div>
        </div>
      ),
    },
    { key: "model", header: "Model", cell: (a) => <span className="mono text-xs">{a.modelName}</span> },
    { key: "status", header: "Status", cell: (a) => <StatusBadge status={a.status} /> },
    { key: "health", header: "Health", cell: (a) => <StatusBadge status={a.health} /> },
    { key: "latency", header: "Avg Latency", cell: (a) => <span className="mono text-xs">{a.avgLatencyMs} ms</span> },
    { key: "success", header: "Success", cell: (a) => <span className="font-medium">{a.successRate}%</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agent Control Tower"
        description="Unified multi-agent orchestration, real-time observability, and deterministic governance across your workspace."
        actions={
          <>
            <PillButton variant="outline" onClick={() => onNavigate("agents")}>
              <Bot className="size-4" /> Manage Agents
            </PillButton>
            <PillButton onClick={() => onNavigate("workflows")}>
              <GitBranch className="size-4" /> Orchestrate Workflow
            </PillButton>
          </>
        }
      />

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Registered Agents" value={kpis.totalAgents} sub={`${kpis.activeAgents} active right now`} />
        <StatCard
          label="Active & Running"
          value={kpis.runningWorkflows}
          sub={`${kpis.completedRuns} of ${kpis.totalRuns} runs completed`}
          tone="ok"
        />
        <StatCard
          label="Pending Approvals"
          value={kpis.pendingApprovals}
          tone={kpis.pendingApprovals > 0 ? "warn" : "ok"}
          sub={`${kpis.openAlerts} open policy alert(s)`}
        />
        <StatCard
          label="Failed Executions"
          value={kpis.failedExecutions}
          tone={kpis.failedExecutions > 0 ? "bad" : "ok"}
          sub="Retryable via Workflow Center"
        />
        <StatCard label="Avg Response Latency" value={`${kpis.avgLatencyMs} ms`} sub="Across orchestrated runs" />
        <StatCard label="Total Token Usage" value={kpis.totalTokens.toLocaleString()} sub="Input + output tokens" />
        <StatCard label="Estimated Exec Cost" value={`$${kpis.totalCostUsd.toFixed(4)}`} sub="Cumulative run spend" />
        <StatCard
          label="System Health"
          value={kpis.failedExecutions === 0 ? "Optimal" : "Attention"}
          tone={kpis.failedExecutions === 0 ? "ok" : "warn"}
          sub="Deterministic policy guard active"
        />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
          <SectionHeading
            title="Token Consumption per Execution"
            description="Recent multi-agent workflow token footprint"
          />
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.executionSeries}>
                <defs>
                  <linearGradient id="apTok" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8DA6F4" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#8DA6F4" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6B7080" }} />
                <YAxis tick={{ fontSize: 11, fill: "#6B7080" }} />
                <Tooltip />
                <Area type="monotone" dataKey="tokens" stroke="#0F1115" strokeWidth={2} fill="url(#apTok)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
          <SectionHeading
            title="Execution Latency Trend (ms)"
            description="End-to-end orchestration latency across traces"
          />
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.executionSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6B7080" }} />
                <YAxis tick={{ fontSize: 11, fill: "#6B7080" }} />
                <Tooltip />
                <Bar dataKey="latencyMs" fill="#A99AF6" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Agent Health & Recent Activity */}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6 xl:col-span-2">
          <SectionHeading title="Agent Health Overview" description="Live status, model bindings, and SLA metrics">
            <PillButton variant="ghost" size="sm" onClick={() => onNavigate("agents")}>
              View all <ArrowRight className="size-3.5" />
            </PillButton>
          </SectionHeading>
          <DataTable
            caption="Agent Health Overview"
            columns={agentCols}
            rows={data.agents}
            rowKey={(a) => a.id}
            pageSize={6}
          />
        </div>

        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
          <SectionHeading title="Recent Control Tower Activity" description="Live telemetry & governance feed">
            <PillButton variant="ghost" size="sm" onClick={() => onNavigate("observability")}>
              Logs <ArrowRight className="size-3.5" />
            </PillButton>
          </SectionHeading>
          <div className="space-y-3">
            {data.recentActivity.map((ev) => (
              <div key={ev.id} className="rounded-2xl border bg-secondary/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">{ev.agent_name}</span>
                  <StatusBadge status={ev.level} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{ev.message}</p>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="mono">{ev.trace_id}</span>
                  <span>{fmtTime(ev.created_at)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
