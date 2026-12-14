import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ErrorState,
  fmtTime,
  LoadingState,
  PageHeader,
  SectionHeading,
  StatCard,
  StatusBadge,
} from "@/components/ap/Kit";
import { DataTable, type Column } from "@/components/ap/DataTable";
import { apiRequest, getCachedApi } from "@/services/api";

interface AnalyticsResponse {
  summary: {
    totalRuns: number;
    completed: number;
    failed: number;
    cancelled: number;
    awaiting: number;
    successRate: number;
    totalTokens: number;
    totalCostUsd: number;
  };
  agentPerformance: Array<{
    id: string;
    name: string;
    roleTitle: string;
    modelName: string;
    totalRuns: number;
    avgLatencyMs: number;
    successRate: number;
    tokens: number;
    costUsd: number;
    failures: number;
  }>;
  costByModel: Array<{ model: string; tokens: number; costUsd: number; calls: number }>;
  failureBreakdown: Array<{
    id: string;
    agentName: string;
    toolName: string;
    status: string;
    reason: string;
    at: string;
  }>;
}

const MODEL_COLORS = ["#0F1115", "#8DA6F4", "#A99AF6", "#5FA884", "#D9A404"];

export function AnalyticsPage({ workspaceId }: { workspaceId: string }) {
  const initialCached = getCachedApi<AnalyticsResponse>("/analytics", workspaceId);
  const [data, setData] = useState<AnalyticsResponse | null>(initialCached);
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    const cached = getCachedApi<AnalyticsResponse>("/analytics", workspaceId);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    apiRequest<AnalyticsResponse>("/analytics")
      .then(setData)
      .catch((e) => {
        if (!getCachedApi("/analytics", workspaceId)) setError(e.message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [workspaceId]);

  if (loading) return <LoadingState label="Generating analytics & utilization report…" />;
  if (error || !data) return <ErrorState title="Could not load analytics" description={error ?? "Error"} retry={load} />;

  const perfCols: Column<AnalyticsResponse["agentPerformance"][number]>[] = [
    { key: "name", header: "Agent", cell: (a) => <span className="font-medium">{a.name}</span> },
    { key: "model", header: "Model", cell: (a) => <span className="mono text-xs">{a.modelName}</span> },
    { key: "runs", header: "Executions", cell: (a) => a.totalRuns },
    { key: "success", header: "Success Rate", cell: (a) => <span className="font-semibold">{a.successRate}%</span> },
    { key: "lat", header: "Avg Latency", cell: (a) => <span className="mono text-xs">{a.avgLatencyMs} ms</span> },
    { key: "tok", header: "Tokens", cell: (a) => a.tokens.toLocaleString() },
    { key: "cost", header: "Cost", cell: (a) => <span className="mono text-xs">${a.costUsd.toFixed(4)}</span> },
  ];

  const failCols: Column<AnalyticsResponse["failureBreakdown"][number]>[] = [
    { key: "agent", header: "Agent", cell: (f) => <span className="font-medium">{f.agentName}</span> },
    { key: "tool", header: "Tool", cell: (f) => <span className="mono text-xs">{f.toolName}</span> },
    { key: "status", header: "Status", cell: (f) => <StatusBadge status={f.status} /> },
    { key: "reason", header: "Failure / Block Reason", cell: (f) => <span className="text-xs text-muted-foreground">{f.reason}</span> },
    { key: "at", header: "Time", cell: (f) => <span className="text-xs text-muted-foreground">{fmtTime(f.at)}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics & Reports"
        description="Compare agent reliability, workflow success rates, token consumption trends, and model cost attribution."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Workflow Success Rate"
          value={`${data.summary.successRate}%`}
          tone={data.summary.successRate >= 80 ? "ok" : "warn"}
          sub={`${data.summary.completed} completed of ${data.summary.totalRuns} runs`}
        />
        <StatCard label="Total Orchestrations" value={data.summary.totalRuns} sub={`${data.summary.awaiting} awaiting approval`} />
        <StatCard label="Cumulative Tokens" value={data.summary.totalTokens.toLocaleString()} sub="Across all model providers" />
        <StatCard label="Total Spend" value={`$${data.summary.totalCostUsd.toFixed(4)}`} sub="Tracked per step & model" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
          <SectionHeading title="Agent Utilization & Execution Volume" description="Total completed runs per agent" />
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.agentPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#6B7080" }} />
                <YAxis tick={{ fontSize: 11, fill: "#6B7080" }} />
                <Tooltip />
                <Bar dataKey="totalRuns" fill="#8DA6F4" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
          <SectionHeading title="Token Distribution by Model" description="Share of workload across configured models" />
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.costByModel}
                  dataKey="tokens"
                  nameKey="model"
                  cx="50%"
                  cy="45%"
                  innerRadius={45}
                  outerRadius={74}
                  paddingAngle={3}
                >
                  {data.costByModel.map((_, idx) => (
                    <Cell key={idx} fill={MODEL_COLORS[idx % MODEL_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
        <SectionHeading title="Agent Performance Comparison" description="Latency, reliability, and cost breakdown by agent" />
        <DataTable caption="Agent Performance Comparison" columns={perfCols} rows={data.agentPerformance} rowKey={(a) => a.id} />
      </div>

      <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
        <SectionHeading title="Failure & Policy Block Analysis" description="Root causes for failed or governance-blocked execution steps" />
        <DataTable
          caption="Failure Breakdown"
          columns={failCols}
          rows={data.failureBreakdown}
          rowKey={(f) => f.id}
          emptyTitle="Zero step failures"
          emptyDescription="All executed workflow steps succeeded without runtime errors or blocks."
        />
      </div>
    </div>
  );
}
