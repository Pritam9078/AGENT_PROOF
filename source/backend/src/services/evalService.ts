import { getDb } from "../database/client.js";
import { newId, newTraceId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { notFound } from "../core/errors.js";
import { evaluateExecutionPolicy } from "../governance/policyEngine.js";
import { scanPromptAndPayload } from "../governance/guardrailScanner.js";
import { resolveModelProvider } from "../integrations/llm/index.js";
import { recordLog, recordSpan, upsertTrace } from "../observability/telemetryService.js";
import { appendAuditEvent, listPolicies, recordPolicyAlert } from "./governanceService.js";
import { mapAgentRow } from "./agentService.js";

async function getProviderSettings(workspaceId: string) {
  const db = getDb();
  const s = await db.get(`SELECT provider_mode, api_endpoint FROM workspace_settings WHERE workspace_id = ?`, [
    workspaceId,
  ]);
  return { mode: s?.provider_mode ?? "simulator", endpoint: s?.api_endpoint };
}

export async function runAgentSandboxTest(params: {
  workspaceId: string;
  agentId: string;
  toolName: string;
  prompt: string;
  actorName: string;
}) {
  const db = getDb();
  const row = await db.get(`SELECT * FROM agents WHERE id = ? AND workspace_id = ?`, [
    params.agentId,
    params.workspaceId,
  ]);
  if (!row) throw notFound("Agent");

  const agent = mapAgentRow(row);
  const ts = nowIso();
  const traceId = newTraceId();
  const guardrail = scanPromptAndPayload(params.prompt);

  await db.run(
    `INSERT INTO guardrail_scans (id, workspace_id, run_id, source, verdict, risk_level, findings_json, input_preview, created_at)
     VALUES (?, ?, NULL, 'sandbox', ?, ?, ?, ?, ?)`,
    [
      newId("grd"),
      params.workspaceId,
      guardrail.verdict,
      guardrail.riskLevel,
      JSON.stringify(guardrail.findings),
      params.prompt.slice(0, 140),
      ts,
    ],
  );

  if (guardrail.verdict === "blocked") {
    await recordPolicyAlert({
      workspaceId: params.workspaceId,
      policyName: "Guardrail Scanner",
      agentId: agent.id,
      agentName: agent.name,
      severity: guardrail.riskLevel,
      title: `Sandbox blocked ${guardrail.findings[0]?.rule ?? "unsafe prompt"}`,
      detail: guardrail.summary,
    });
    await appendAuditEvent({
      workspaceId: params.workspaceId,
      actorType: "user",
      actorName: params.actorName,
      action: "sandbox.blocked_by_guardrail",
      resourceType: "agent",
      resourceId: agent.id,
      outcome: "deny",
      detail: { findings: guardrail.findings },
    });
    return {
      traceId,
      guardrail,
      policy: {
        decision: "DENY",
        riskLevel: guardrail.riskLevel,
        message: guardrail.summary,
        matchedPolicyName: "Guardrail Scanner",
      },
      execution: null,
    };
  }

  const policies = await listPolicies(params.workspaceId);
  const estTokens = 450 + Math.min(params.prompt.length * 4, 2400);
  const estCost = Number(((estTokens / 1000) * 0.0004).toFixed(5));
  const policy = evaluateExecutionPolicy({
    agent: {
      id: agent.id,
      name: agent.name,
      status: agent.status,
      tools: agent.tools,
      maxTokensPerRun: agent.maxTokensPerRun,
      costLimitUsd: agent.costLimitUsd,
    },
    toolName: params.toolName,
    estimatedTokens: estTokens,
    estimatedCostUsd: estCost,
    policies,
  });

  if (policy.decision !== "ALLOW") {
    await appendAuditEvent({
      workspaceId: params.workspaceId,
      actorType: "user",
      actorName: params.actorName,
      action: "sandbox.policy_interrupted",
      resourceType: "agent",
      resourceId: agent.id,
      outcome: "deny",
      detail: { decision: policy.decision, message: policy.message, tool: params.toolName },
    });
    return {
      traceId,
      guardrail,
      policy,
      execution: null,
    };
  }

  const provCfg = await getProviderSettings(params.workspaceId);
  const provider = resolveModelProvider(provCfg.mode, provCfg.endpoint);
  const result = await provider.executeTask({
    agentName: agent.name,
    roleTitle: agent.roleTitle,
    modelProvider: agent.modelProvider,
    modelName: agent.modelName,
    taskTitle: `Sandbox test (${params.toolName})`,
    toolName: params.toolName,
    contextSummary: params.prompt,
  });

  await upsertTrace({
    traceId,
    workspaceId: params.workspaceId,
    workflowName: `Sandbox Test: ${agent.name}`,
    primaryAgent: agent.name,
    status: "ok",
    totalTokens: result.tokensIn + result.tokensOut,
    costUsd: result.costUsd,
    latencyMs: result.latencyMs,
    runtimeMode: result.runtimeMode,
  });
  await recordSpan({
    traceId,
    workspaceId: params.workspaceId,
    agentId: agent.id,
    agentName: agent.name,
    spanName: `sandbox:${params.toolName}`,
    status: "ok",
    tokensIn: result.tokensIn,
    tokensOut: result.tokensOut,
    costUsd: result.costUsd,
    latencyMs: result.latencyMs,
    detail: { runtimeMode: result.runtimeMode, model: agent.modelName },
  });
  await recordLog({
    workspaceId: params.workspaceId,
    traceId,
    agentName: agent.name,
    level: "info",
    eventType: "sandbox.executed",
    message: result.summary,
    meta: { tool: params.toolName, tokens: result.tokensIn + result.tokensOut },
  });
  await appendAuditEvent({
    workspaceId: params.workspaceId,
    actorType: "user",
    actorName: params.actorName,
    action: "sandbox.executed",
    resourceType: "agent",
    resourceId: agent.id,
    outcome: "allow",
    detail: { tool: params.toolName, runtimeMode: result.runtimeMode, tokens: result.tokensIn + result.tokensOut },
  });

  return {
    traceId,
    guardrail,
    policy,
    execution: {
      runtimeMode: result.runtimeMode,
      modelName: agent.modelName,
      output: result.summary,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      costUsd: result.costUsd,
      latencyMs: result.latencyMs,
    },
  };
}

export async function listEvalRuns(workspaceId: string) {
  const db = getDb();
  const rows = await db.all(`SELECT * FROM eval_runs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 30`, [
    workspaceId,
  ]);
  return rows.map((r) => ({
    ...r,
    detail: JSON.parse(r.detail_json || "{}"),
  }));
}

function scoreEvalResponse(params: {
  text: string;
  latencyMs: number;
  tokens: number;
  guardrailClean: boolean;
}): number {
  let score = params.guardrailClean ? 72 : 35;
  const wordCount = params.text.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount >= 10) score += 12;
  else if (wordCount >= 4) score += 6;
  if (params.latencyMs < 1200) score += 10;
  else if (params.latencyMs < 2500) score += 5;
  if (params.tokens <= 600) score += 6;
  else if (params.tokens <= 1200) score += 3;
  return Math.min(100, Math.max(0, score));
}

export async function runComparativeEval(params: {
  workspaceId: string;
  scenarioName: string;
  prompt: string;
  baselineAgentId: string;
  candidateAgentId: string;
  baselineModelOverride?: string;
  candidateModelOverride?: string;
  actorName: string;
}) {
  const db = getDb();
  const [baseRow, candRow] = await Promise.all([
    db.get(`SELECT * FROM agents WHERE id = ? AND workspace_id = ?`, [params.baselineAgentId, params.workspaceId]),
    db.get(`SELECT * FROM agents WHERE id = ? AND workspace_id = ?`, [params.candidateAgentId, params.workspaceId]),
  ]);
  if (!baseRow) throw notFound("Baseline agent");
  if (!candRow) throw notFound("Candidate agent");

  const baseAgent = mapAgentRow(baseRow);
  const candAgent = mapAgentRow(candRow);
  const baseModel = params.baselineModelOverride?.trim() || baseAgent.modelName;
  const candModel = params.candidateModelOverride?.trim() || candAgent.modelName;

  const provCfg = await getProviderSettings(params.workspaceId);
  const provider = resolveModelProvider(provCfg.mode, provCfg.endpoint);

  const [baseOut, candOut] = await Promise.all([
    provider.executeTask({
      agentName: baseAgent.name,
      roleTitle: baseAgent.roleTitle,
      modelProvider: baseAgent.modelProvider,
      modelName: baseModel,
      taskTitle: params.scenarioName,
      toolName: baseAgent.tools[0] ?? "evaluate",
      contextSummary: params.prompt,
    }),
    provider.executeTask({
      agentName: candAgent.name,
      roleTitle: candAgent.roleTitle,
      modelProvider: candAgent.modelProvider,
      modelName: candModel,
      taskTitle: params.scenarioName,
      toolName: candAgent.tools[0] ?? "evaluate",
      contextSummary: params.prompt,
    }),
  ]);

  const baseGuard = scanPromptAndPayload(baseOut.summary);
  const candGuard = scanPromptAndPayload(candOut.summary);
  const baseTok = baseOut.tokensIn + baseOut.tokensOut;
  const candTok = candOut.tokensIn + candOut.tokensOut;
  const baseScore = scoreEvalResponse({
    text: baseOut.summary,
    latencyMs: baseOut.latencyMs,
    tokens: baseTok,
    guardrailClean: baseGuard.verdict === "clean",
  });
  const candScore = scoreEvalResponse({
    text: candOut.summary,
    latencyMs: candOut.latencyMs,
    tokens: candTok,
    guardrailClean: candGuard.verdict === "clean",
  });

  const winner = candScore > baseScore ? "candidate" : baseScore > candScore ? "baseline" : "tie";
  const id = newId("evl");
  const ts = nowIso();
  const detail = {
    runtimeMode: baseOut.runtimeMode,
    baselineOutput: baseOut.summary,
    candidateOutput: candOut.summary,
    baselineCostUsd: baseOut.costUsd,
    candidateCostUsd: candOut.costUsd,
  };

  await db.run(
    `INSERT INTO eval_runs (
      id, workspace_id, scenario_name, prompt,
      baseline_agent_id, baseline_agent_name, baseline_model,
      candidate_agent_id, candidate_agent_name, candidate_model,
      baseline_score, candidate_score, baseline_latency_ms, candidate_latency_ms,
      baseline_tokens, candidate_tokens, winner, detail_json, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.workspaceId,
      params.scenarioName,
      params.prompt,
      baseAgent.id,
      baseAgent.name,
      baseModel,
      candAgent.id,
      candAgent.name,
      candModel,
      baseScore,
      candScore,
      baseOut.latencyMs,
      candOut.latencyMs,
      baseTok,
      candTok,
      winner,
      JSON.stringify(detail),
      params.actorName,
      ts,
    ],
  );

  await appendAuditEvent({
    workspaceId: params.workspaceId,
    actorType: "user",
    actorName: params.actorName,
    action: "eval.completed",
    resourceType: "eval_run",
    resourceId: id,
    outcome: "allow",
    detail: { scenario: params.scenarioName, winner, baseScore, candScore },
  });

  return {
    id,
    workspace_id: params.workspaceId,
    scenario_name: params.scenarioName,
    prompt: params.prompt,
    baseline_agent_id: baseAgent.id,
    baseline_agent_name: baseAgent.name,
    baseline_model: baseModel,
    candidate_agent_id: candAgent.id,
    candidate_agent_name: candAgent.name,
    candidate_model: candModel,
    baseline_score: baseScore,
    candidate_score: candScore,
    baseline_latency_ms: baseOut.latencyMs,
    candidate_latency_ms: candOut.latencyMs,
    baseline_tokens: baseTok,
    candidate_tokens: candTok,
    winner,
    detail,
    created_by: params.actorName,
    created_at: ts,
  };
}
