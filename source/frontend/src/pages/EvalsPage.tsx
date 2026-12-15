import { useEffect, useState } from "react";
import { Award, Play, Sparkles } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import {
  ErrorState,
  fmtTime,
  LoadingState,
  PageHeader,
  PillButton,
  SectionHeading,
  StatusBadge,
} from "@/components/ap/Kit";
import { DataTable, type Column } from "@/components/ap/DataTable";
import { apiRequest, getCachedApi } from "@/services/api";
import { hasCapability } from "@/services/rbac";
import type { AgentItem, RoleName } from "@/types";

interface EvalRun {
  id: string;
  scenario_name: string;
  prompt: string;
  baseline_agent_name: string;
  baseline_model: string;
  candidate_agent_name: string;
  candidate_model: string;
  baseline_score: number;
  candidate_score: number;
  baseline_latency_ms: number;
  candidate_latency_ms: number;
  baseline_tokens: number;
  candidate_tokens: number;
  winner: "baseline" | "candidate" | "tie";
  detail: {
    runtimeMode?: string;
    baselineOutput?: string;
    candidateOutput?: string;
  };
  created_by: string;
  created_at: string;
}

const EVAL_PRESETS = [
  {
    name: "Treasury Variance Audit",
    prompt: "Evaluate vendor invoice batch #402 for anomaly risks and summarize remediation policy checks.",
  },
  {
    name: "Incident Containment Brief",
    prompt: "Analyze pod crash-loop spikes on api-gateway and recommend safe rollback containment.",
  },
];

export function EvalsPage({ workspaceId, userRole }: { workspaceId: string; userRole: RoleName }) {
  const canRunEval = hasCapability(userRole, "workflows.execute");
  const cachedAg = getCachedApi<{ items: AgentItem[] }>("/agents", workspaceId);
  const cachedEv = getCachedApi<{ items: EvalRun[] }>("/evals", workspaceId);
  const [agents, setAgents] = useState<AgentItem[]>(cachedAg?.items ?? []);
  const [evals, setEvals] = useState<EvalRun[]>(cachedEv?.items ?? []);
  const [selected, setSelected] = useState<EvalRun | null>(cachedEv?.items?.[0] ?? null);
  const [loading, setLoading] = useState(!(cachedAg && cachedEv));
  const [error, setError] = useState<string | null>(null);

  const [scenarioName, setScenarioName] = useState(EVAL_PRESETS[0].name);
  const [prompt, setPrompt] = useState(EVAL_PRESETS[0].prompt);
  const [baseAgentId, setBaseAgentId] = useState(cachedAg?.items?.[0]?.id ?? "");
  const [candAgentId, setCandAgentId] = useState(cachedAg?.items?.[1]?.id ?? cachedAg?.items?.[0]?.id ?? "");
  const [baseModel, setBaseModel] = useState("openai/gpt-oss-20b");
  const [candModel, setCandModel] = useState("openai/gpt-oss-120b");
  const [running, setRunning] = useState(false);

  const load = () => {
    const cAg = getCachedApi<{ items: AgentItem[] }>("/agents", workspaceId);
    const cEv = getCachedApi<{ items: EvalRun[] }>("/evals", workspaceId);
    if (cAg && cEv) {
      setAgents(cAg.items);
      setEvals(cEv.items);
      setSelected((prev) => (prev && cEv.items.find((e) => e.id === prev.id)) ?? cEv.items[0] ?? null);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    Promise.all([
      apiRequest<{ items: AgentItem[] }>("/agents"),
      apiRequest<{ items: EvalRun[] }>("/evals"),
    ])
      .then(([agRes, evRes]) => {
        setAgents(agRes.items);
        setEvals(evRes.items);
        if (agRes.items.length > 0) {
          setBaseAgentId((prev) =>
            prev && agRes.items.some((a) => a.id === prev) ? prev : agRes.items[0].id,
          );
          setCandAgentId((prev) =>
            prev && agRes.items.some((a) => a.id === prev)
              ? prev
              : (agRes.items[1]?.id ?? agRes.items[0].id),
          );
        }
        setSelected((prev) =>
          (prev && evRes.items.find((e) => e.id === prev.id)) ?? evRes.items[0] ?? null,
        );
      })
      .catch((e) => {
        if (!getCachedApi("/evals", workspaceId)) setError(e.message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [workspaceId]);

  const handleRunEval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baseAgentId || !candAgentId) return;
    setRunning(true);
    try {
      const res = await apiRequest<EvalRun>("/evals/run", {
        method: "POST",
        body: JSON.stringify({
          scenarioName,
          prompt,
          baselineAgentId: baseAgentId,
          candidateAgentId: candAgentId,
          baselineModelOverride: baseModel,
          candidateModelOverride: candModel,
        }),
      });
      toast.success(`Eval complete — Winner: ${res.winner.toUpperCase()}`);
      setSelected(res);
      load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setRunning(false);
    }
  };

  if (loading && agents.length === 0) return <LoadingState label="Loading AgentProof Evals…" />;
  if (error) return <ErrorState title="Could not load evaluations" description={error} retry={load} />;

  const chartData = selected
    ? [
        { metric: "Quality Score", Baseline: selected.baseline_score, Candidate: selected.candidate_score },
        { metric: "Tokens Used", Baseline: selected.baseline_tokens, Candidate: selected.candidate_tokens },
        { metric: "Latency (ms)", Baseline: selected.baseline_latency_ms, Candidate: selected.candidate_latency_ms },
      ]
    : [];

  const cols: Column<EvalRun>[] = [
    {
      key: "scenario",
      header: "Scenario",
      cell: (r) => (
        <div>
          <div className="font-medium text-foreground">{r.scenario_name}</div>
          <div className="text-[11px] text-muted-foreground truncate max-w-xs">{r.prompt}</div>
        </div>
      ),
    },
    {
      key: "pair",
      header: "Comparison",
      cell: (r) => (
        <div className="space-y-0.5 text-xs">
          <div className="whitespace-nowrap font-medium text-foreground">
            {r.baseline_agent_name}{" "}
            <span className="mono text-[11px] font-normal text-muted-foreground">({r.baseline_model})</span>
          </div>
          <div className="whitespace-nowrap text-muted-foreground">
            vs <span className="font-medium text-foreground">{r.candidate_agent_name}</span>{" "}
            <span className="mono text-[11px]">({r.candidate_model})</span>
          </div>
        </div>
      ),
    },
    {
      key: "scores",
      header: "Scores",
      cell: (r) => (
        <span className="whitespace-nowrap font-semibold text-xs tabular-nums">
          {r.baseline_score} vs {r.candidate_score}
        </span>
      ),
    },
    {
      key: "winner",
      header: "Winner",
      cell: (r) => (
        <span className="inline-flex whitespace-nowrap items-center rounded-full border bg-secondary px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-foreground">
          {r.winner}
        </span>
      ),
    },
    { key: "at", header: "Run At", cell: (r) => <span className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">{fmtTime(r.created_at)}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AgentProof Evals & Model Benchmarking"
        description="Run live A/B comparisons between agents and Groq models to measure compliance, response quality, latency, and token cost before promotion."
      />

      {/* Run Benchmark Form */}
      {canRunEval && (
        <form onSubmit={handleRunEval} className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs space-y-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeading title="New A/B Evaluation Run" description="Compare two agent/model configurations on the exact same scenario" />
          <div className="flex flex-wrap gap-1.5">
            {EVAL_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => {
                  setScenarioName(p.name);
                  setPrompt(p.prompt);
                }}
                className="rounded-full border bg-secondary/50 px-3 py-1 text-[11px] font-medium hover:bg-secondary cursor-pointer"
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Scenario Name</label>
            <input
              required
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Benchmark Prompt</label>
            <input
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border bg-secondary/35 p-4 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Baseline Configuration</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={baseAgentId}
                onChange={(e) => setBaseAgentId(e.target.value)}
                aria-label="Baseline Agent"
                className="h-9 rounded-xl border bg-background px-3 text-xs"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <select
                value={baseModel}
                onChange={(e) => setBaseModel(e.target.value)}
                aria-label="Baseline Model"
                className="h-9 rounded-xl border bg-background px-3 text-xs"
              >
                <option value="openai/gpt-oss-20b">openai/gpt-oss-20b (Groq Fast)</option>
                <option value="openai/gpt-oss-120b">openai/gpt-oss-120b (Groq Reasoning)</option>
                <option value="qwen/qwen3.8-27b">qwen/qwen3.8-27b (Groq)</option>
              </select>
            </div>
          </div>

          <div className="rounded-2xl border bg-secondary/35 p-4 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Candidate Configuration</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={candAgentId}
                onChange={(e) => setCandAgentId(e.target.value)}
                aria-label="Candidate Agent"
                className="h-9 rounded-xl border bg-background px-3 text-xs"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <select
                value={candModel}
                onChange={(e) => setCandModel(e.target.value)}
                aria-label="Candidate Model"
                className="h-9 rounded-xl border bg-background px-3 text-xs"
              >
                <option value="openai/gpt-oss-120b">openai/gpt-oss-120b (Groq Reasoning)</option>
                <option value="openai/gpt-oss-20b">openai/gpt-oss-20b (Groq Fast)</option>
                <option value="qwen/qwen3.8-27b">qwen/qwen3.8-27b (Groq)</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <PillButton type="submit" disabled={running || agents.length === 0}>
            <Play className="size-4" />
            {running ? "Running Side-by-Side Eval…" : "Run Benchmark"}
          </PillButton>
        </div>
      </form>
      )}

      {/* Side-by-Side Winner & Chart */}
      {selected && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs space-y-4 sm:p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeading
                title={`Result: ${selected.scenario_name}`}
                description={`Winner: ${selected.winner.toUpperCase()} · Runtime: ${selected.detail?.runtimeMode ?? "groq"}`}
              />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Award className="size-3.5" /> Winner: {selected.winner}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border bg-secondary/35 p-4">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Baseline · {selected.baseline_agent_name}</span>
                  <span className="rounded-full border bg-card px-2 py-0.5">{selected.baseline_score}/100</span>
                </div>
                <div className="mono mt-1 text-[11px] text-muted-foreground">
                  {selected.baseline_model} · {selected.baseline_latency_ms} ms · {selected.baseline_tokens} tok
                </div>
                <p className="mt-2 text-xs text-foreground leading-relaxed">
                  {selected.detail?.baselineOutput ?? "—"}
                </p>
              </div>

              <div className="rounded-2xl border bg-secondary/35 p-4">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Candidate · {selected.candidate_agent_name}</span>
                  <span className="rounded-full border bg-card px-2 py-0.5">{selected.candidate_score}/100</span>
                </div>
                <div className="mono mt-1 text-[11px] text-muted-foreground">
                  {selected.candidate_model} · {selected.candidate_latency_ms} ms · {selected.candidate_tokens} tok
                </div>
                <p className="mt-2 text-xs text-foreground leading-relaxed">
                  {selected.detail?.candidateOutput ?? "—"}
                </p>
              </div>
            </div>
          </div>

          <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6 lg:col-span-5">
            <SectionHeading title="Metric Comparison" description="Score, token footprint, and latency" />
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="metric" tick={{ fontSize: 11, fill: "#6B7080" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#6B7080" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar dataKey="Baseline" fill="#8DA6F4" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Candidate" fill="#0F1115" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Historical Evals Table */}
      <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
        <SectionHeading title="Evaluation History" description="Click any saved eval run to inspect detailed responses">
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Sparkles className="size-3.5" /> {evals.length} saved benchmarks
          </span>
        </SectionHeading>
        <DataTable
          caption="Evaluation Runs"
          columns={cols}
          rows={evals}
          rowKey={(r) => r.id}
          onRowClick={(r) => setSelected(r)}
          emptyTitle="No evaluations yet"
          emptyDescription="Run your first Baseline vs Candidate benchmark above to persist comparisons."
        />
      </div>
    </div>
  );
}
