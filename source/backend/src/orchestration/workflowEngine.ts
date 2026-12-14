import { getDb } from "../database/client.js";
import { newId, newTraceId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { notFound, badRequest } from "../core/errors.js";
import { evaluateExecutionPolicy } from "../governance/policyEngine.js";
import { resolveModelProvider } from "../integrations/llm/index.js";
import { recordLog, recordSpan, upsertTrace } from "../observability/telemetryService.js";
import { appendAuditEvent, listPolicies, recordPolicyAlert } from "../services/governanceService.js";
import { mapAgentRow } from "../services/agentService.js";

export interface WorkflowNodeDef {
  stepKey: string;
  agentId: string;
  taskTitle: string;
  toolName: string;
  executionGroup: number;
  dependsOn?: string[];
  simulateFailure?: boolean;
}

function getWorkspaceProviderConfig(workspaceId: string): { mode: string; endpoint?: string } {
  const db = getDb();
  const s = db.prepare(`SELECT provider_mode, api_endpoint FROM workspace_settings WHERE workspace_id = ?`).get(workspaceId);
  return { mode: s?.provider_mode ?? "simulator", endpoint: s?.api_endpoint };
}

function updateAgentStats(agentId: string, latencyMs: number, succeeded: boolean): void {
  const db = getDb();
  const row = db.prepare(`SELECT avg_latency_ms, success_rate, total_runs FROM agents WHERE id = ?`).get(agentId);
  if (!row) return;
  const total = Number(row.total_runs) + 1;
  const newAvgLat = Math.round(((Number(row.avg_latency_ms) * Number(row.total_runs)) + latencyMs) / total);
  const prevSuccCount = (Number(row.success_rate) / 100) * Number(row.total_runs);
  const newSuccRate = Number((((prevSuccCount + (succeeded ? 1 : 0)) / total) * 100).toFixed(1));
  db.prepare(
    `UPDATE agents SET avg_latency_ms = ?, success_rate = ?, total_runs = ?, last_heartbeat = ?, updated_at = ? WHERE id = ?`,
  ).run(newAvgLat, newSuccRate, total, nowIso(), nowIso(), agentId);
}

async function executeSingleStep(params: {
  workspaceId: string;
  runId: string;
  workflowName: string;
  traceId: string;
  step: any;
  contextSummary: string;
  skipHitlCheck?: boolean;
  forceFailOverride?: boolean;
}): Promise<{ status: "completed" | "awaiting_approval" | "failed" | "blocked"; outputText: string; tokens: number; cost: number; latency: number; error?: string }> {
  const db = getDb();
  const { workspaceId, runId, workflowName, traceId, step, contextSummary, skipHitlCheck, forceFailOverride } = params;
  const agentRow = db.prepare(`SELECT * FROM agents WHERE id = ? AND workspace_id = ?`).get(step.agent_id, workspaceId);
  if (!agentRow) {
    throw notFound(`Agent ${step.agent_id}`);
  }
  const agent = mapAgentRow(agentRow);
  const startedAt = nowIso();
  db.prepare(`UPDATE workflow_steps SET status = 'running', started_at = ? WHERE id = ?`).run(startedAt, step.id);

  // Estimate step footprint before deterministic governance check
  const estTokens = 850 + (step.task_title.length * 14);
  const estCost = Number(((estTokens / 1000) * 0.0005).toFixed(5));
  const policies = listPolicies(workspaceId);

  const evalResult = evaluateExecutionPolicy({
    agent: {
      id: agent.id,
      name: agent.name,
      status: agent.status,
      tools: agent.tools,
      maxTokensPerRun: agent.maxTokensPerRun,
      costLimitUsd: agent.costLimitUsd,
    },
    toolName: step.tool_name,
    estimatedTokens: estTokens,
    estimatedCostUsd: estCost,
    policies,
  });

  if (evalResult.decision === "DENY") {
    const errMsg = evalResult.message;
    db.prepare(
      `UPDATE workflow_steps SET status = 'blocked', error_message = ?, completed_at = ? WHERE id = ?`,
    ).run(errMsg, nowIso(), step.id);

    recordSpan({
      traceId,
      workspaceId,
      agentId: agent.id,
      agentName: agent.name,
      spanName: `${step.tool_name} [BLOCKED]`,
      status: "error",
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
      latencyMs: 12,
      detail: { reasonCodes: evalResult.reasonCodes, message: errMsg },
    });

    recordLog({
      workspaceId,
      traceId,
      runId,
      agentName: agent.name,
      level: "error",
      eventType: "governance.blocked",
      message: errMsg,
      meta: { stepKey: step.step_key, policy: evalResult.matchedPolicyName },
    });

    recordPolicyAlert({
      workspaceId,
      policyId: evalResult.matchedPolicyId,
      policyName: evalResult.matchedPolicyName ?? "Governance Guard",
      agentId: agent.id,
      agentName: agent.name,
      severity: evalResult.riskLevel,
      title: `Blocked tool "${step.tool_name}" in ${workflowName}`,
      detail: errMsg,
    });

    appendAuditEvent({
      workspaceId,
      actorType: "agent",
      actorName: agent.name,
      action: "step.blocked",
      resourceType: "workflow_step",
      resourceId: step.id,
      outcome: "deny",
      detail: { workflowName, tool: step.tool_name, reason: errMsg },
    });

    updateAgentStats(agent.id, 12, false);
    return { status: "blocked", outputText: "", tokens: 0, cost: 0, latency: 12, error: errMsg };
  }

  if (evalResult.decision === "REQUIRE_APPROVAL" && !skipHitlCheck) {
    db.prepare(`UPDATE workflow_steps SET status = 'awaiting_approval' WHERE id = ?`).run(step.id);

    const approvalId = newId("apr");
    db.prepare(
      `INSERT INTO approvals (id, workspace_id, run_id, step_id, agent_id, agent_name, workflow_name, action_summary, tool_name, risk_level, reason, context_json, status, requested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(
      approvalId,
      workspaceId,
      runId,
      step.id,
      agent.id,
      agent.name,
      workflowName,
      step.task_title,
      step.tool_name,
      evalResult.riskLevel,
      evalResult.message,
      JSON.stringify({ traceId, stepKey: step.step_key, contextSummary }),
      nowIso(),
    );

    db.prepare(
      `INSERT INTO agent_messages (id, run_id, workspace_id, from_agent, to_agent, message_type, summary, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, 'approval_request', ?, ?, ?)`,
    ).run(
      newId("msg"),
      runId,
      workspaceId,
      agent.name,
      "Human Governance Gate",
      `Paused for HITL approval (${approvalId}): ${step.task_title} via ${step.tool_name}`,
      JSON.stringify({ approvalId, riskLevel: evalResult.riskLevel }),
      nowIso(),
    );

    recordSpan({
      traceId,
      workspaceId,
      agentId: agent.id,
      agentName: agent.name,
      spanName: `${step.tool_name} [HITL PAUSE]`,
      status: "paused",
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
      latencyMs: 18,
      detail: { approvalId, policy: evalResult.matchedPolicyName },
    });

    recordLog({
      workspaceId,
      traceId,
      runId,
      agentName: agent.name,
      level: "warn",
      eventType: "hitl.requested",
      message: `Execution paused awaiting human approval (${approvalId}) for "${step.tool_name}".`,
      meta: { approvalId, riskLevel: evalResult.riskLevel },
    });

    appendAuditEvent({
      workspaceId,
      actorType: "agent",
      actorName: agent.name,
      action: "approval.requested",
      resourceType: "approval",
      resourceId: approvalId,
      outcome: "info",
      detail: { workflowName, tool: step.tool_name, riskLevel: evalResult.riskLevel },
    });

    return { status: "awaiting_approval", outputText: "", tokens: 0, cost: 0, latency: 18 };
  }

  // Execute via ModelProvider (simulator, groq, or openai_compat)
  const providerCfg = getWorkspaceProviderConfig(workspaceId);
  const provider = resolveModelProvider(providerCfg.mode, providerCfg.endpoint);
  const inputPayload = JSON.parse(step.input_payload || "{}");
  const forceFailure = forceFailOverride ?? Boolean(inputPayload.simulateFailure);

  try {
    const result = await provider.executeTask({
      agentName: agent.name,
      roleTitle: agent.roleTitle,
      modelProvider: agent.modelProvider,
      modelName: agent.modelName,
      taskTitle: step.task_title,
      toolName: step.tool_name,
      contextSummary,
      forceSimulateFailure: forceFailure,
    });

    const totalStepTokens = result.tokensIn + result.tokensOut;
    db.prepare(
      `UPDATE workflow_steps
       SET status = 'completed', output_payload = ?, tokens_used = ?, cost_usd = ?, latency_ms = ?, error_message = NULL, completed_at = ?
       WHERE id = ?`,
    ).run(
      JSON.stringify(result.structuredResult),
      totalStepTokens,
      result.costUsd,
      result.latencyMs,
      nowIso(),
      step.id,
    );

    recordSpan({
      traceId,
      workspaceId,
      agentId: agent.id,
      agentName: agent.name,
      spanName: `${step.tool_name} (${step.step_key})`,
      status: "ok",
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      costUsd: result.costUsd,
      latencyMs: result.latencyMs,
      detail: { runtimeMode: result.runtimeMode, model: agent.modelName },
    });

    recordLog({
      workspaceId,
      traceId,
      runId,
      agentName: agent.name,
      level: "info",
      eventType: "step.completed",
      message: result.summary,
      meta: { tokens: totalStepTokens, costUsd: result.costUsd, latencyMs: result.latencyMs },
    });

    updateAgentStats(agent.id, result.latencyMs, true);
    return {
      status: "completed",
      outputText: result.summary,
      tokens: totalStepTokens,
      cost: result.costUsd,
      latency: result.latencyMs,
    };
  } catch (err: any) {
    const errMsg = err?.message ?? "Execution error";
    db.prepare(
      `UPDATE workflow_steps SET status = 'failed', error_message = ?, latency_ms = 140, completed_at = ? WHERE id = ?`,
    ).run(errMsg, nowIso(), step.id);

    recordSpan({
      traceId,
      workspaceId,
      agentId: agent.id,
      agentName: agent.name,
      spanName: `${step.tool_name} [FAILED]`,
      status: "error",
      tokensIn: 120,
      tokensOut: 0,
      costUsd: 0.0001,
      latencyMs: 140,
      detail: { error: errMsg },
    });

    recordLog({
      workspaceId,
      traceId,
      runId,
      agentName: agent.name,
      level: "error",
      eventType: "step.failed",
      message: errMsg,
      meta: { stepKey: step.step_key },
    });

    appendAuditEvent({
      workspaceId,
      actorType: "agent",
      actorName: agent.name,
      action: "step.failed",
      resourceType: "workflow_step",
      resourceId: step.id,
      outcome: "deny",
      detail: { error: errMsg },
    });

    updateAgentStats(agent.id, 140, false);
    return { status: "failed", outputText: "", tokens: 120, cost: 0.0001, latency: 140, error: errMsg };
  }
}

async function drivePendingGroups(params: {
  workspaceId: string;
  runId: string;
  approvedStepId?: string;
  forceFailStepId?: string;
}) {
  const db = getDb();
  const run = db.prepare(`SELECT * FROM workflow_runs WHERE id = ? AND workspace_id = ?`).get(params.runId, params.workspaceId);
  if (!run) throw notFound("Workflow run");

  const steps = db
    .prepare(`SELECT * FROM workflow_steps WHERE run_id = ? ORDER BY execution_group ASC, step_order ASC`)
    .all(params.runId);

  const groups = [...new Set(steps.map((s) => Number(s.execution_group)))].sort((a, b) => a - b);
  let totalTokens = Number(run.total_tokens || 0);
  let totalCost = Number(run.estimated_cost || 0);
  let totalLatency = Number(run.duration_ms || 0);
  let lastAgents: string[] = [];
  let rollingContext = run.input_summary;

  for (const grp of groups) {
    const groupSteps = db
      .prepare(`SELECT * FROM workflow_steps WHERE run_id = ? AND execution_group = ? ORDER BY step_order ASC`)
      .all(params.runId, grp);

    const pendingInGroup = groupSteps.filter((s) =>
      s.status === "pending" || (params.approvedStepId && s.id === params.approvedStepId),
    );
    if (pendingInGroup.length === 0) {
      // Collect context from already completed group
      const done = groupSteps.filter((s) => s.status === "completed");
      if (done.length > 0) lastAgents = done.map((d) => d.agent_name);
      continue;
    }

    // Record agent-to-agent handoffs from previous group
    if (lastAgents.length > 0) {
      for (const st of pendingInGroup) {
        const fromAgent = lastAgents[0];
        if (fromAgent !== st.agent_name) {
          db.prepare(
            `INSERT INTO agent_messages (id, run_id, workspace_id, from_agent, to_agent, message_type, summary, payload_json, created_at)
             VALUES (?, ?, ?, ?, ?, 'handoff', ?, ?, ?)`,
          ).run(
            newId("msg"),
            params.runId,
            params.workspaceId,
            fromAgent,
            st.agent_name,
            `Delegated "${st.task_title}" (group ${grp}) with verified upstream context.`,
            JSON.stringify({ group: grp, tool: st.tool_name }),
            nowIso(),
          );
        }
      }
    }

    const results = await Promise.all(
      pendingInGroup.map((st) =>
        executeSingleStep({
          workspaceId: params.workspaceId,
          runId: params.runId,
          workflowName: run.workflow_name,
          traceId: run.trace_id,
          step: st,
          contextSummary: rollingContext,
          skipHitlCheck: Boolean(params.approvedStepId && st.id === params.approvedStepId),
          forceFailOverride: params.forceFailStepId ? st.id === params.forceFailStepId : undefined,
        }),
      ),
    );

    totalTokens += results.reduce((acc, r) => acc + r.tokens, 0);
    totalCost = Number((totalCost + results.reduce((acc, r) => acc + r.cost, 0)).toFixed(5));
    totalLatency += Math.max(...results.map((r) => r.latency), 0);

    const failed = results.find((r) => r.status === "failed" || r.status === "blocked");
    if (failed) {
      db.prepare(
        `UPDATE workflow_runs SET status = 'failed', total_tokens = ?, estimated_cost = ?, duration_ms = ?, error_message = ?, completed_at = ? WHERE id = ?`,
      ).run(totalTokens, totalCost, totalLatency, failed.error ?? "Step failed", nowIso(), params.runId);
      upsertTrace({
        traceId: run.trace_id,
        workspaceId: params.workspaceId,
        runId: params.runId,
        workflowName: run.workflow_name,
        primaryAgent: pendingInGroup[0]?.agent_name ?? "Orchestrator",
        status: "error",
        totalTokens,
        costUsd: totalCost,
        latencyMs: totalLatency,
        runtimeMode: getWorkspaceProviderConfig(params.workspaceId).mode,
      });
      return;
    }

    const paused = results.find((r) => r.status === "awaiting_approval");
    if (paused) {
      db.prepare(
        `UPDATE workflow_runs SET status = 'awaiting_approval', total_tokens = ?, estimated_cost = ?, duration_ms = ? WHERE id = ?`,
      ).run(totalTokens, totalCost, totalLatency, params.runId);
      upsertTrace({
        traceId: run.trace_id,
        workspaceId: params.workspaceId,
        runId: params.runId,
        workflowName: run.workflow_name,
        primaryAgent: pendingInGroup[0]?.agent_name ?? "Orchestrator",
        status: "awaiting_approval",
        totalTokens,
        costUsd: totalCost,
        latencyMs: totalLatency,
        runtimeMode: getWorkspaceProviderConfig(params.workspaceId).mode,
      });
      return;
    }

    lastAgents = pendingInGroup.map((s) => s.agent_name);
    rollingContext = results.map((r) => r.outputText).join(" | ");
  }

  db.prepare(
    `UPDATE workflow_runs SET status = 'completed', total_tokens = ?, estimated_cost = ?, duration_ms = ?, error_message = NULL, completed_at = ? WHERE id = ?`,
  ).run(totalTokens, totalCost, totalLatency, nowIso(), params.runId);

  upsertTrace({
    traceId: run.trace_id,
    workspaceId: params.workspaceId,
    runId: params.runId,
    workflowName: run.workflow_name,
    primaryAgent: steps[0]?.agent_name ?? "Orchestrator",
    status: "ok",
    totalTokens,
    costUsd: totalCost,
    latencyMs: totalLatency,
    runtimeMode: getWorkspaceProviderConfig(params.workspaceId).mode,
  });

  appendAuditEvent({
    workspaceId: params.workspaceId,
    actorType: "system",
    actorName: "WorkflowEngine",
    action: "workflow.completed",
    resourceType: "workflow_run",
    resourceId: params.runId,
    outcome: "allow",
    detail: { workflowName: run.workflow_name, totalTokens, totalCost },
  });
}

export async function startWorkflowExecution(params: {
  workspaceId: string;
  workflowId: string;
  inputSummary: string;
  actorName: string;
  triggerSource?: string;
}) {
  const db = getDb();
  const wf = db.prepare(`SELECT * FROM workflows WHERE id = ? AND workspace_id = ?`).get(params.workflowId, params.workspaceId);
  if (!wf) throw notFound("Workflow");

  const nodes: WorkflowNodeDef[] = JSON.parse(wf.nodes_json || "[]");
  if (nodes.length === 0) throw badRequest("Workflow has no configured agent steps.");

  const runId = newId("run");
  const traceId = newTraceId();
  const startedAt = nowIso();
  const providerMode = getWorkspaceProviderConfig(params.workspaceId).mode;

  db.prepare(
    `INSERT INTO workflow_runs (id, workspace_id, workflow_id, workflow_name, trace_id, trigger_source, input_summary, status, total_tokens, estimated_cost, duration_ms, started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'running', 0, 0, 0, ?)`,
  ).run(runId, params.workspaceId, wf.id, wf.name, traceId, params.triggerSource ?? "manual", params.inputSummary, startedAt);

  // Resolve primary agent for trace header
  const firstAgent = db.prepare(`SELECT name FROM agents WHERE id = ?`).get(nodes[0].agentId);
  upsertTrace({
    traceId,
    workspaceId: params.workspaceId,
    runId,
    workflowName: wf.name,
    primaryAgent: firstAgent?.name ?? "Orchestrator",
    status: "ok",
    totalTokens: 0,
    costUsd: 0,
    latencyMs: 0,
    runtimeMode: providerMode,
    startedAt,
  });

  nodes.forEach((n, idx) => {
    const ag = db.prepare(`SELECT name FROM agents WHERE id = ?`).get(n.agentId);
    db.prepare(
      `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, input_payload)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(
      newId("stp"),
      runId,
      params.workspaceId,
      n.stepKey,
      idx + 1,
      n.agentId,
      ag?.name ?? n.agentId,
      n.taskTitle,
      n.toolName,
      n.executionGroup,
      JSON.stringify({ inputSummary: params.inputSummary, simulateFailure: Boolean(n.simulateFailure) }),
    );
  });

  recordLog({
    workspaceId: params.workspaceId,
    traceId,
    runId,
    agentName: "WorkflowEngine",
    level: "info",
    eventType: "workflow.started",
    message: `Started ${wf.execution_mode} workflow "${wf.name}" (${nodes.length} steps).`,
  });

  appendAuditEvent({
    workspaceId: params.workspaceId,
    actorType: "user",
    actorName: params.actorName,
    action: "workflow.executed",
    resourceType: "workflow_run",
    resourceId: runId,
    outcome: "allow",
    detail: { workflowId: wf.id, workflowName: wf.name, traceId },
  });

  await drivePendingGroups({ workspaceId: params.workspaceId, runId });
  return db.prepare(`SELECT * FROM workflow_runs WHERE id = ?`).get(runId);
}

export async function resumeWorkflowAfterApproval(workspaceId: string, runId: string, stepId: string) {
  await drivePendingGroups({ workspaceId, runId, approvedStepId: stepId });
  const db = getDb();
  return db.prepare(`SELECT * FROM workflow_runs WHERE id = ?`).get(runId);
}

export async function retryWorkflowRun(workspaceId: string, runId: string, actorName: string) {
  const db = getDb();
  const run = db.prepare(`SELECT * FROM workflow_runs WHERE id = ? AND workspace_id = ?`).get(runId, workspaceId);
  if (!run) throw notFound("Workflow run");

  // Reset failed or blocked steps back to pending (and clear simulateFailure flag so retry succeeds!)
  const failedSteps = db
    .prepare(`SELECT * FROM workflow_steps WHERE run_id = ? AND status IN ('failed', 'blocked')`)
    .all(runId);
  if (failedSteps.length === 0) throw badRequest("No failed or blocked steps to retry in this run.");

  for (const st of failedSteps) {
    const payload = JSON.parse(st.input_payload || "{}");
    payload.simulateFailure = false;
    db.prepare(
      `UPDATE workflow_steps SET status = 'pending', error_message = NULL, input_payload = ? WHERE id = ?`,
    ).run(JSON.stringify(payload), st.id);
  }
  db.prepare(`UPDATE workflow_runs SET status = 'running', error_message = NULL, completed_at = NULL WHERE id = ?`).run(runId);

  recordLog({
    workspaceId,
    traceId: run.trace_id,
    runId,
    agentName: "WorkflowEngine",
    level: "info",
    eventType: "workflow.retried",
    message: `Operator ${actorName} retried ${failedSteps.length} failed step(s).`,
  });

  appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "workflow.retried",
    resourceType: "workflow_run",
    resourceId: runId,
    outcome: "allow",
    detail: { retriedSteps: failedSteps.map((s) => s.step_key) },
  });

  await drivePendingGroups({ workspaceId, runId });
  return db.prepare(`SELECT * FROM workflow_runs WHERE id = ?`).get(runId);
}
