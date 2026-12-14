import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { RefreshCw } from "lucide-react";
import {
  ErrorState,
  FilterBar,
  fmtTime,
  LoadingState,
  PageHeader,
  PillButton,
  SectionHeading,
  StatusBadge,
} from "@/components/ap/Kit";
import { DataTable, type Column } from "@/components/ap/DataTable";
import { apiRequest, getCachedApi } from "@/services/api";

interface TraceItem {
  id: string;
  trace_id: string;
  workflow_name: string;
  primary_agent: string;
  status: string;
  total_tokens: number;
  cost_usd: number;
  latency_ms: number;
  runtime_mode: string;
  started_at: string;
  spans: Array<{
    id: string;
    agent_name: string;
    span_name: string;
    status: string;
    tokens_in: number;
    tokens_out: number;
    cost_usd: number;
    latency_ms: number;
    started_at: string;
  }>;
}

interface ObservabilityResponse {
  traces: TraceItem[];
  logs: Array<{
    id: string;
    trace_id: string;
    agent_name: string;
    level: string;
    event_type: string;
    message: string;
    created_at: string;
  }>;
  tokenTrend: Array<{ run: string; tokens: number; latencyMs: number; costMillidollars: number }>;
  agentLatency: Array<{ name: string; avgLatencyMs: number; successRate: number; failures: number }>;
}

export function ObservabilityPage({ workspaceId }: { workspaceId: string }) {
  const initialCached = getCachedApi<ObservabilityResponse>("/observability?", workspaceId);
  const [data, setData] = useState<ObservabilityResponse | null>(initialCached);
  const [selectedTrace, setSelectedTrace] = useState<TraceItem | null>(initialCached?.traces?.[0] ?? null);
  const [level, setLevel] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    const params = new URLSearchParams();
    if (level !== "all") params.set("level", level);
    if (search) params.set("search", search);
    const reqPath = `/observability?${params.toString()}`;
    const cached = getCachedApi<ObservabilityResponse>(reqPath, workspaceId);
    if (cached) {
      setData(cached);
      setSelectedTrace((prev) => (prev ? (cached.traces.find((t) => t.trace_id === prev.trace_id) ?? cached.traces[0] ?? null) : (cached.traces[0] ?? null)));
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    apiRequest<ObservabilityResponse>(reqPath)
      .then((res) => {
        setData(res);
        setSelectedTrace((prev) => {
          if (prev) {
            const matched = res.traces.find((t) => t.trace_id === prev.trace_id);
            if (matched) return matched;
          }
          return res.traces[0] ?? null;
        });
      })
      .catch((e) => {
        if (!getCachedApi(reqPath, workspaceId)) setError(e.message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [workspaceId, level]);

  if (loading && !data) return <LoadingState label="Loading telemetry & trace waterfall…" />;
  if (error || !data) {
    return <ErrorState title="Could not load observability data" description={error ?? "Error"} retry={load} />;
  }

  const logCols: Column<ObservabilityResponse["logs"][number]>[] = [
    { key: "level", header: "Level", cell: (l) => <StatusBadge status={l.level} /> },
    { key: "agent", header: "Agent", cell: (l) => <span className="font-medium">{l.agent_name}</span> },
    { key: "event", header: "Event", cell: (l) => <span className="mono text-xs">{l.event_type}</span> },
    { key: "message", header: "Message", cell: (l) => <span className="text-xs text-muted-foreground">{l.message}</span> },
    { key: "trace", header: "Trace ID", cell: (l) => <span className="mono text-xs">{l.trace_id}</span> },
    { key: "at", header: "Timestamp", cell: (l) => <span className="text-xs text-muted-foreground">{fmtTime(l.created_at)}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Observability Center"
        description="Inspect distributed agent traces, per-step span waterfalls, token consumption, latency telemetry, and live execution logs."
        actions={
          <PillButton variant="outline" onClick={load}>
            <RefreshCw className="size-4" /> Refresh Telemetry
          </PillButton>
        }
      />

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border bg-card p-6 shadow-xs">
          <SectionHeading title="Agent Latency Comparison (ms)" description="Average execution time per registered agent" />
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.agentLatency}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#6B7080" }} />
                <YAxis tick={{ fontSize: 11, fill: "#6B7080" }} />
                <Tooltip />
                <Bar dataKey="avgLatencyMs" fill="#8DA6F4" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-3xl border bg-card p-6 shadow-xs">
          <SectionHeading title="Token & Cost Trajectory" description="Token footprint across recent workflow traces" />
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.tokenTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="run" tick={{ fontSize: 11, fill: "#6B7080" }} />
                <YAxis tick={{ fontSize: 11, fill: "#6B7080" }} />
                <Tooltip />
                <Bar dataKey="tokens" fill="#0F1115" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Trace Explorer & Span Waterfall */}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
          <SectionHeading title="Distributed Traces" description="Click any trace to inspect child agent spans" />
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {data.traces.map((tr) => (
              <button
                key={tr.id}
                type="button"
                onClick={() => setSelectedTrace(tr)}
                className={`w-full rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                  selectedTrace?.trace_id === tr.trace_id ? "border-primary bg-secondary/70" : "hover:bg-secondary/35"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="mono break-all text-xs font-semibold">{tr.trace_id}</span>
                  <StatusBadge status={tr.status} />
                </div>
                <div className="mt-1 text-xs font-medium text-foreground truncate">{tr.workflow_name}</div>
                <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                  <span>{tr.total_tokens} tok · ${Number(tr.cost_usd).toFixed(4)}</span>
                  <span>{tr.latency_ms} ms</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6 xl:col-span-2">
          <SectionHeading
            title={selectedTrace ? `Span Timeline — ${selectedTrace.trace_id}` : "Span Timeline"}
            description={selectedTrace ? `${selectedTrace.workflow_name} (${selectedTrace.runtime_mode} runtime)` : ""}
          />
          {!selectedTrace ? (
            <p className="text-sm text-muted-foreground">Select a trace on the left.</p>
          ) : (
            <div className="space-y-2.5">
              {selectedTrace.spans.map((sp) => {
                const widthPct = Math.max(8, Math.min(100, Math.round((sp.latency_ms / Math.max(selectedTrace.latency_ms, 500)) * 100)));
                return (
                  <div key={sp.id} className="rounded-2xl border bg-secondary/35 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-foreground">{sp.agent_name}</span>{" "}
                        <span className="mono text-muted-foreground">· {sp.span_name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="mono text-[11px] text-muted-foreground">
                          {sp.tokens_in} in / {sp.tokens_out} out · ${Number(sp.cost_usd).toFixed(4)} · {sp.latency_ms} ms
                        </span>
                        <StatusBadge status={sp.status} />
                      </div>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor:
                            sp.status === "error"
                              ? "var(--risk-critical)"
                              : sp.status === "paused"
                                ? "var(--risk-medium)"
                                : "var(--grad-peri)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Execution Logs */}
      <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
        <SectionHeading title="Real-Time Execution Logs" description="Filterable stream across all orchestrated runs and safety checks" />
        <FilterBar search={search} onSearch={(v) => { setSearch(v); }} placeholder="Filter logs by message, agent, or trace…">
          {(["all", "info", "warn", "error"] as const).map((lv) => (
            <PillButton
              key={lv}
              size="sm"
              variant={level === lv ? "primary" : "outline"}
              onClick={() => setLevel(lv)}
              className="capitalize"
            >
              {lv}
            </PillButton>
          ))}
          <PillButton size="sm" variant="outline" onClick={load}>
            Apply Search
          </PillButton>
        </FilterBar>
        <DataTable caption="Execution Logs" columns={logCols} rows={data.logs} rowKey={(l) => l.id} pageSize={8} />
      </div>
    </div>
  );
}
