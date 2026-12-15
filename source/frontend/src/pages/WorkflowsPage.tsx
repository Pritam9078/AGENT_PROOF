import { useEffect, useState } from "react";
import { ArrowRight, GitBranch, MessageSquare, Play, Plus, RotateCcw } from "lucide-react";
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
import { Modal } from "@/components/ui/Modal";
import { apiRequest, apiStreamPost, getCachedApi } from "@/services/api";
import { hasCapability } from "@/services/rbac";
import type { AgentItem, RoleName, WorkflowDef, WorkflowNodeDef, WorkflowRun } from "@/types";

export function WorkflowsPage({
  workspaceId,
  userRole,
  onWorkflowChanged,
}: {
  workspaceId: string;
  userRole: RoleName;
  onWorkflowChanged?: () => void;
}) {
  const canExecute = hasCapability(userRole, "workflows.execute");
  const cachedWf = getCachedApi<{ workflows: WorkflowDef[]; runs: WorkflowRun[] }>("/workflows", workspaceId);
  const cachedAg = getCachedApi<{ items: AgentItem[] }>("/agents", workspaceId);
  const [workflows, setWorkflows] = useState<WorkflowDef[]>(cachedWf?.workflows ?? []);
  const [runs, setRuns] = useState<WorkflowRun[]>(cachedWf?.runs ?? []);
  const [agents, setAgents] = useState<AgentItem[]>(cachedAg?.items ?? []);
  const [selectedRun, setSelectedRun] = useState<WorkflowRun | null>(cachedWf?.runs?.[0] ?? null);
  const [loading, setLoading] = useState(!(cachedWf && cachedAg));
  const [error, setError] = useState<string | null>(null);

  const [runInput, setRunInput] = useState("Analyze weekly cluster anomalies and validate remediation");
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [streamEvents, setStreamEvents] = useState<Array<{ event: string; label: string }>>([]);

  // Create workflow modal
  const [createOpen, setCreateOpen] = useState(false);
  const [wfName, setWfName] = useState("");
  const [wfDesc, setWfDesc] = useState("");
  const [execMode, setExecMode] = useState<"sequential" | "parallel" | "hybrid">("hybrid");
  const [nodes, setNodes] = useState<WorkflowNodeDef[]>([
    { stepKey: "step_1", agentId: "agt_planner", taskTitle: "Decompose Request", toolName: "decompose_goal", executionGroup: 1 },
    { stepKey: "step_2", agentId: "agt_research", taskTitle: "Gather Context", toolName: "query_knowledge", executionGroup: 2 },
  ]);

  const load = () => {
    const cWf = getCachedApi<{ workflows: WorkflowDef[]; runs: WorkflowRun[] }>("/workflows", workspaceId);
    const cAg = getCachedApi<{ items: AgentItem[] }>("/agents", workspaceId);
    if (cWf && cAg) {
      setWorkflows(cWf.workflows);
      setRuns(cWf.runs);
      setAgents(cAg.items);
      setSelectedRun((prev) => (prev ? (cWf.runs.find((r) => r.id === prev.id) ?? cWf.runs[0] ?? null) : (cWf.runs[0] ?? null)));
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    Promise.all([
      apiRequest<{ workflows: WorkflowDef[]; runs: WorkflowRun[] }>("/workflows"),
      apiRequest<{ items: AgentItem[] }>("/agents"),
    ])
      .then(([wfRes, agRes]) => {
        setWorkflows(wfRes.workflows);
        setRuns(wfRes.runs);
        setAgents(agRes.items);
        setSelectedRun((prev) => {
          if (!prev) return wfRes.runs[0] ?? null;
          return wfRes.runs.find((r) => r.id === prev.id) ?? wfRes.runs[0] ?? null;
        });
      })
      .catch((e) => {
        if (!getCachedApi("/workflows", workspaceId)) setError(e.message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [workspaceId]);

  const handleExecute = async (workflowId: string) => {
    setExecutingId(workflowId);
    setStreamEvents([{ event: "connecting", label: "Opening SSE execution stream…" }]);
    try {
      let finalRun: WorkflowRun | null = null;
      await apiStreamPost(`/workflows/${workflowId}/execute-stream`, { inputSummary: runInput }, (evt, data) => {
        if (evt === "run_started") {
          setStreamEvents((p) => [...p, { event: evt, label: `Run ${data.runId} dispatched (${data.stepsTotal} steps)` }]);
        } else if (evt === "guardrail") {
          setStreamEvents((p) => [
            ...p,
            { event: evt, label: `Guardrail scan: ${String(data.verdict).toUpperCase()} — ${data.summary}` },
          ]);
        } else if (evt === "step_started") {
          setStreamEvents((p) => [
            ...p,
            { event: evt, label: `Running ${data.agentName} (${data.toolName}) [Group ${data.group}]…` },
          ]);
        } else if (evt === "a2a_message") {
          setStreamEvents((p) => [...p, { event: evt, label: `A2A Handoff: ${data.fromAgent} → ${data.toAgent}` }]);
        } else if (evt === "step_finished") {
          setStreamEvents((p) => [
            ...p,
            { event: evt, label: `${data.agentName}: ${data.status} (${data.tokens ?? 0} tok · ${data.latencyMs ?? 0} ms)` },
          ]);
        } else if (evt === "run_completed" && data?.run) {
          finalRun = data.run as WorkflowRun;
        } else if (evt === "run_error") {
          throw new Error(data?.message ?? "Stream execution failed");
        }
      });

      if (finalRun) {
        const completed = finalRun as WorkflowRun;
        toast.success(`Run ${completed.id} status: ${completed.status.replace(/_/g, " ")}`);
        setSelectedRun(completed);
      }
      onWorkflowChanged?.();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setExecutingId(null);
    }
  };

  const handleRetry = async (runId: string) => {
    try {
      const run = await apiRequest<WorkflowRun>(`/workflow-runs/${runId}/retry`, { method: "POST" });
      toast.success(`Retried run ${run.id}: ${run.status}`);
      setSelectedRun(run);
      onWorkflowChanged?.();
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/workflows", {
        method: "POST",
        body: JSON.stringify({
          name: wfName,
          description: wfDesc,
          executionMode: execMode,
          nodes,
        }),
      });
      toast.success(`Workflow "${wfName}" created`);
      setCreateOpen(false);
      setWfName("");
      setWfDesc("");
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const addNodeRow = () => {
    const firstAgent = agents[0];
    setNodes((prev) => [
      ...prev,
      {
        stepKey: `step_${prev.length + 1}`,
        agentId: firstAgent?.id ?? "agt_analyst",
        taskTitle: "Verify Step Output",
        toolName: firstAgent?.tools[0] ?? "verify_policy",
        executionGroup: execMode === "parallel" ? 1 : prev.length + 1,
      },
    ]);
  };

  if (loading) return <LoadingState label="Loading multi-agent orchestrator…" />;
  if (error) return <ErrorState title="Failed to load workflows" description={error} retry={load} />;

  // Group steps of selectedRun by execution_group so parallel nodes render side by side!
  const stepGroups = selectedRun
    ? [...new Set(selectedRun.steps.map((s) => s.execution_group))].sort((a, b) => a - b)
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workflow Orchestration"
        description="Design sequential, parallel, or hybrid multi-agent DAG pipelines, execute live runs, visualize agent-to-agent handoffs, and retry failed steps."
        actions={
          canExecute ? (
            <PillButton
              onClick={() => {
                if (agents.length > 0) {
                  setNodes((prev) =>
                    prev.map((n, idx) => {
                      if (agents.some((a) => a.id === n.agentId)) return n;
                      const fallback = agents[idx % agents.length];
                      return {
                        ...n,
                        agentId: fallback.id,
                        toolName: fallback.tools[0] ?? n.toolName,
                      };
                    }),
                  );
                }
                setCreateOpen(true);
              }}
            >
              <Plus className="size-4" /> Create Workflow
            </PillButton>
          ) : undefined
        }
      />

      {/* Trigger Input + Workflow Templates */}
      <div className="rounded-3xl border bg-card p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <SectionHeading title="Configured Multi-Agent Pipelines" description="Click Run to dispatch steps through Governance & Observability" />
          <input
            value={runInput}
            onChange={(e) => setRunInput(e.target.value)}
            aria-label="Workflow execution input prompt"
            placeholder="Execution prompt / payload summary…"
            className="h-9 w-full max-w-md rounded-full border bg-background px-4 text-xs"
          />
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {workflows.map((wf) => (
            <div key={wf.id} className="flex flex-col justify-between rounded-2xl border bg-secondary/35 p-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-card px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground border">
                    {wf.execution_mode}
                  </span>
                  <span className="text-xs text-muted-foreground">{wf.nodes.length} agent steps</span>
                </div>
                <h3 className="mt-2 font-display text-base font-medium text-foreground">{wf.name}</h3>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{wf.description}</p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {wf.nodes.map((n) => (
                    <span key={n.stepKey} className="mono rounded-full border bg-card px-2 py-0.5 text-[10px]">
                      G{n.executionGroup}:{n.toolName}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t pt-3">
                <span className="text-[11px] text-muted-foreground">By {wf.created_by}</span>
                {canExecute && (
                  <PillButton
                    size="sm"
                    disabled={executingId === wf.id}
                    onClick={() => handleExecute(wf.id)}
                  >
                    <Play className="size-3.5" /> {executingId === wf.id ? "Streaming…" : "Execute"}
                  </PillButton>
                )}
              </div>
            </div>
          ))}
        </div>

        {streamEvents.length > 0 && (
          <div className="mt-5 rounded-2xl border bg-secondary/40 p-4">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <span>Live Execution Stream (SSE)</span>
              {executingId && <span className="text-primary animate-pulse">Streaming…</span>}
            </div>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {streamEvents.map((ev, idx) => (
                <div key={idx} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-1.5 text-xs">
                  <span className="mono rounded bg-secondary px-1.5 py-0.5 text-[10px] uppercase">{ev.event}</span>
                  <span className="truncate text-foreground">{ev.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Run History + Live Execution & A2A Inspector */}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
          <SectionHeading title="Execution History" description="Select a run to inspect DAG steps & A2A flow" />
          <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
            {runs.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRun(r)}
                className={`w-full rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                  selectedRun?.id === r.id ? "border-primary bg-secondary/70 shadow-xs" : "bg-card hover:bg-secondary/35"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 font-medium text-sm text-foreground truncate">{r.workflow_name}</span>
                  <StatusBadge status={r.status} />
                </div>
                <p className="mt-1 truncate text-xs text-muted-foreground">{r.input_summary}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                  <span className="mono break-all">{r.id}</span>
                  <span className="shrink-0">
                    {r.total_tokens} tok · {r.duration_ms} ms
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6 xl:col-span-2">
          {!selectedRun ? (
            <div className="py-12 text-center text-sm text-muted-foreground">Select a workflow run to inspect.</div>
          ) : (
            <div className="min-w-0 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <GitBranch className="size-4 shrink-0 text-muted-foreground" />
                    <h2 className="font-display text-lg font-medium">{selectedRun.workflow_name}</h2>
                    <StatusBadge status={selectedRun.status} />
                  </div>
                  <p className="mt-1 break-words text-xs text-muted-foreground">
                    Run <span className="mono">{selectedRun.id}</span> · Trace{" "}
                    <span className="mono">{selectedRun.trace_id}</span> · Started {fmtTime(selectedRun.started_at)}
                  </p>
                  {selectedRun.error_message && (
                    <p className="mt-2 rounded-xl border border-[color-mix(in_oklab,var(--risk-critical)_30%,transparent)] bg-[color-mix(in_oklab,var(--risk-critical)_8%,transparent)] px-3 py-1.5 text-xs text-[var(--risk-critical)]">
                      {selectedRun.error_message}
                    </p>
                  )}
                </div>
                {canExecute && selectedRun.status === "failed" && (
                  <PillButton size="sm" onClick={() => handleRetry(selectedRun.id)}>
                    <RotateCcw className="size-3.5" /> Retry Failed Steps
                  </PillButton>
                )}
              </div>

              {/* Execution Sequence / Parallel Groups */}
              <div>
                <SectionHeading
                  title="Execution Graph (Sequential & Parallel Groups)"
                  description="Tasks in the same group execute concurrently; downstream groups wait for prior completion & governance clearance."
                />
                <div className="space-y-3">
                  {stepGroups.map((grp) => {
                    const grpSteps = selectedRun.steps.filter((s) => s.execution_group === grp);
                    return (
                      <div key={grp} className="rounded-2xl border bg-secondary/35 p-3">
                        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Group {grp} {grpSteps.length > 1 ? "(Parallel Execution)" : "(Sequential Step)"}
                        </div>
                        <div className={`grid gap-3 ${grpSteps.length > 1 ? "md:grid-cols-2" : ""}`}>
                          {grpSteps.map((st) => (
                            <div key={st.id} className="rounded-xl border bg-card p-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-sm">{st.agent_name}</span>
                                <StatusBadge status={st.status} />
                              </div>
                              <div className="mt-1 text-xs text-foreground">{st.task_title}</div>
                              <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                                <span className="mono">tool: {st.tool_name}</span>
                                <span>
                                  {st.tokens_used} tok · {st.latency_ms} ms
                                </span>
                              </div>
                              {st.error_message && (
                                <div className="mt-1.5 text-[11px] text-[var(--risk-critical)]">{st.error_message}</div>
                              )}
                              {(() => {
                                const text = String(st.output?.response ?? st.output?.summary ?? "").trim();
                                if (!text) return null;
                                return (
                                  <p className="mt-2 line-clamp-2 rounded-lg border bg-secondary/35 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                                    {text}
                                  </p>
                                );
                              })()}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Agent-to-Agent Communication */}
              <div>
                <SectionHeading title="Agent-to-Agent Communication Trace" description="Verified handoffs and governance escalations" />
                {selectedRun.messages.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No inter-agent handoff messages recorded for this run yet.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedRun.messages.map((m) => (
                      <div key={m.id} className="flex items-start gap-3 rounded-2xl border bg-secondary/30 p-3 text-xs">
                        <MessageSquare className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                            <span>{m.from_agent}</span>
                            <ArrowRight className="size-3 text-muted-foreground" />
                            <span>{m.to_agent}</span>
                            <span className="ml-auto rounded-full border bg-card px-2 py-0.5 text-[10px] uppercase text-muted-foreground">
                              {m.message_type}
                            </span>
                          </div>
                          <p className="mt-1 text-muted-foreground">{m.summary}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Create Workflow Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Multi-Agent Workflow"
        description="Assign multiple agents across sequential or parallel execution groups."
      >
        <form onSubmit={handleCreateWorkflow} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground">Workflow Name</label>
              <input
                required
                value={wfName}
                onChange={(e) => setWfName(e.target.value)}
                placeholder="e.g. Security Audit & Escalation"
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Execution Mode</label>
              <select
                value={execMode}
                onChange={(e) => setExecMode(e.target.value as any)}
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
              >
                <option value="sequential">Sequential</option>
                <option value="parallel">Parallel</option>
                <option value="hybrid">Hybrid (Seq + Parallel)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Description</label>
            <input
              required
              value={wfDesc}
              onChange={(e) => setWfDesc(e.target.value)}
              placeholder="Pipeline purpose and expected outputs…"
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Agent Steps</span>
              <PillButton size="sm" variant="outline" onClick={addNodeRow}>
                <Plus className="size-3" /> Add Step
              </PillButton>
            </div>
            {nodes.map((n, idx) => (
              <div key={idx} className="grid gap-2 rounded-2xl border bg-secondary/35 p-3 sm:grid-cols-4">
                <select
                  value={n.agentId}
                  onChange={(e) => {
                    const ag = agents.find((a) => a.id === e.target.value);
                    setNodes((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, agentId: e.target.value, toolName: ag?.tools[0] ?? item.toolName }
                          : item,
                      ),
                    );
                  }}
                  className="h-8 rounded-lg border bg-card px-2 text-xs"
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <input
                  value={n.taskTitle}
                  onChange={(e) =>
                    setNodes((prev) => prev.map((item, i) => (i === idx ? { ...item, taskTitle: e.target.value } : item)))
                  }
                  placeholder="Task title"
                  className="h-8 rounded-lg border bg-card px-2 text-xs"
                />
                <input
                  value={n.toolName}
                  onChange={(e) =>
                    setNodes((prev) => prev.map((item, i) => (i === idx ? { ...item, toolName: e.target.value } : item)))
                  }
                  placeholder="Tool name"
                  className="h-8 rounded-lg border bg-card px-2 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  value={n.executionGroup}
                  onChange={(e) =>
                    setNodes((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, executionGroup: Number(e.target.value) } : item)),
                    )
                  }
                  title="Execution Group (same number = parallel)"
                  className="h-8 rounded-lg border bg-card px-2 text-xs"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <PillButton variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </PillButton>
            <PillButton type="submit">Save Workflow</PillButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
