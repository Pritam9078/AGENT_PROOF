import { getDb, type Db } from "./client.js";
import { hoursAgoIso, minutesAgoIso } from "../core/time.js";
import { hashPassword } from "../core/hash.js";
import { appendAuditEvent } from "../services/governanceService.js";
import { effectiveProviderMode, env } from "../config/env.js";

async function ensureSeedCredentials(db: Db): Promise<void> {
  const users = await db.all(`SELECT id FROM workspace_users`);
  const ts = minutesAgoIso(1);
  for (const u of users) {
    const hasCred = await db.get(`SELECT user_id FROM user_credentials WHERE user_id = ?`, [u.id]);
    if (!hasCred) {
      const { hash, salt } = hashPassword("AgentProof!2026");
      await db.run(
        `INSERT INTO user_credentials (user_id, password_hash, salt, updated_at) VALUES (?, ?, ?, ?)`,
        [u.id, hash, salt, ts],
      );
    }
  }
}

export async function seedDatabase(dbInstance?: Db): Promise<void> {
  const db = dbInstance ?? getDb();
  const existing = await db.get(`SELECT COUNT(*) AS cnt FROM workspaces`);
  if (existing && Number(existing.cnt) > 0) {
    await ensureSeedCredentials(db);
    return;
  }

  const ws1 = "ws_core_ops";
  const ws2 = "ws_finops";
  const tOld = hoursAgoIso(18);
  const tMed = hoursAgoIso(6);
  const tRecent = minutesAgoIso(25);

  await db.run(`INSERT INTO workspaces (id, name, slug, environment, created_at) VALUES (?, ?, ?, ?, ?)`, [
    ws1,
    "Core AI Operations",
    "core-ai-ops",
    "production",
    tOld,
  ]);
  await db.run(`INSERT INTO workspaces (id, name, slug, environment, created_at) VALUES (?, ?, ?, ?, ?)`, [
    ws2,
    "FinOps & Compliance Lab",
    "finops-lab",
    "staging",
    tOld,
  ]);

  const initialMode = effectiveProviderMode();
  const initialEndpoint = initialMode === "groq" ? "https://api.groq.com/openai/v1" : env.LLM_BASE_URL;
  const initialModel = initialMode === "groq" ? "openai/gpt-oss-20b" : env.LLM_DEFAULT_MODEL;
  for (const ws of [ws1, ws2]) {
    await db.run(
      `INSERT INTO workspace_settings (workspace_id, provider_mode, default_model, api_endpoint, hitl_auto_escalate, notify_on_failure, notify_on_policy_hit, notify_on_approval, retention_days, updated_at)
       VALUES (?, ?, ?, ?, 1, 1, 1, 1, 90, ?)`,
      [ws, initialMode, initialModel, initialEndpoint, tRecent],
    );
  }

  const users = [
    ["usr_admin", ws1, "Pritam Das", "pritam@agentproof.dev", "admin"],
    ["usr_ops", ws1, "Elena Vance", "elena@agentproof.dev", "operator"],
    ["usr_appr", ws1, "Marcus Chen", "marcus@agentproof.dev", "approver"],
    ["usr_aud", ws1, "Sora Patel", "sora@agentproof.dev", "auditor"],
    ["usr_admin2", ws2, "Pritam Das", "pritam@agentproof.dev", "admin"],
  ];
  for (const [id, ws, name, email, role] of users) {
    await db.run(
      `INSERT INTO workspace_users (id, workspace_id, name, email, role, status, created_at) VALUES (?, ?, ?, ?, ?, 'active', ?)`,
      [id, ws, name, email, role, tOld],
    );
  }
  await ensureSeedCredentials(db);

  const agents = [
    {
      id: "agt_planner",
      ws: ws1,
      name: "PlannerPrime-01",
      role: "Task Decomposition & Routing",
      desc: "Decomposes incoming operational intents into deterministic multi-agent DAG steps and routes context.",
      status: "active",
      health: "healthy",
      version: "v2.4.1",
      provider: initialMode,
      model: "gpt-4o-mini",
      caps: ["task_planning", "dag_routing", "context_synthesis"],
      tools: ["decompose_goal", "route_handoff", "read_kb"],
      maxTok: 12000,
      costCap: 2.0,
      lat: 310,
      succ: 98.4,
      runs: 64,
    },
    {
      id: "agt_research",
      ws: ws1,
      name: "ScoutResearcher-02",
      role: "Knowledge & Telemetry Retrieval",
      desc: "Queries indexed documentation, incident history, and structured vector sources with tenant isolation.",
      status: "active",
      health: "healthy",
      version: "v1.9.0",
      provider: initialMode,
      model: "gemini-2.5-flash",
      caps: ["hybrid_search", "evidence_grounding", "citation_check"],
      tools: ["query_knowledge", "fetch_metrics", "summarize_evidence"],
      maxTok: 16000,
      costCap: 1.5,
      lat: 280,
      succ: 97.2,
      runs: 82,
    },
    {
      id: "agt_analyst",
      ws: ws1,
      name: "RiskSentinel-03",
      role: "Compliance & Policy Verifier",
      desc: "Screens proposed actions for prompt-injection signals, PII exposure, and SLA compliance before execution.",
      status: "active",
      health: "healthy",
      version: "v3.1.0",
      provider: initialMode,
      model: "claude-3-5-sonnet",
      caps: ["policy_scoring", "injection_guard", "anomaly_detection"],
      tools: ["scan_payload", "verify_policy", "score_risk"],
      maxTok: 10000,
      costCap: 3.0,
      lat: 440,
      succ: 99.1,
      runs: 59,
    },
    {
      id: "agt_executor",
      ws: ws1,
      name: "OpsExecutor-04",
      role: "Downstream Action & API Runner",
      desc: "Executes approved infrastructure patches, webhook notifications, and payout dispatches through governed tools.",
      status: "active",
      health: "healthy",
      version: "v2.0.3",
      provider: initialMode,
      model: "gpt-4o",
      caps: ["webhook_dispatch", "infra_remediation", "settlement_exec"],
      tools: ["dispatch_webhook", "deploy_patch", "execute_payout"],
      maxTok: 8000,
      costCap: 2.5,
      lat: 520,
      succ: 92.5,
      runs: 41,
    },
    {
      id: "agt_reviewer",
      ws: ws1,
      name: "QAValidator-05",
      role: "Post-Execution Evaluator",
      desc: "Verifies final outputs against acceptance criteria and emits structured reliability benchmarks.",
      status: "paused",
      health: "healthy",
      version: "v1.3.2",
      provider: initialMode,
      model: "llama-3.3-70b-versatile",
      caps: ["output_eval", "regression_check"],
      tools: ["validate_output", "emit_report"],
      maxTok: 9000,
      costCap: 1.2,
      lat: 390,
      succ: 95.0,
      runs: 28,
    },
    {
      id: "agt_finops",
      ws: ws2,
      name: "TreasuryAuditor-01",
      role: "FinOps & Spend Reconciliation",
      desc: "Monitors multi-cloud API consumption and reconciles daily agent token budgets.",
      status: "active",
      health: "healthy",
      version: "v1.1.0",
      provider: initialMode,
      model: "llama-3.1-8b-instant",
      caps: ["cost_audit", "budget_forecast"],
      tools: ["fetch_metrics", "emit_report", "execute_payout"],
      maxTok: 10000,
      costCap: 1.8,
      lat: 265,
      succ: 98.0,
      runs: 19,
    },
  ];

  for (const a of agents) {
    await db.run(
      `INSERT INTO agents (id, workspace_id, name, role_title, description, status, health, version, model_provider, model_name, capabilities_json, tools_json, max_tokens_per_run, cost_limit_usd, avg_latency_ms, success_rate, total_runs, last_heartbeat, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        a.id,
        a.ws,
        a.name,
        a.role,
        a.desc,
        a.status,
        a.health,
        a.version,
        a.provider,
        a.model,
        JSON.stringify(a.caps),
        JSON.stringify(a.tools),
        a.maxTok,
        a.costCap,
        a.lat,
        a.succ,
        a.runs,
        tRecent,
        tOld,
        tRecent,
      ],
    );
    await db.run(
      `INSERT INTO agent_versions (id, agent_id, version, model_provider, model_name, changelog, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [`ver_${a.id}`, a.id, a.version, a.provider, a.model, "Seeded baseline configuration", "Pritam Das", tOld],
    );
  }

  const policies = [
    {
      id: "pol_hitl_sensitive",
      ws: ws1,
      name: "Sensitive Action HITL Gate",
      desc: "Requires explicit human operator approval before any agent executes deploy_patch or execute_payout.",
      type: "hitl_gate",
      scope: "all_agents",
      restricted: [],
      hitl: ["deploy_patch", "execute_payout"],
      maxTok: 20000,
      maxCost: 5.0,
      risk: "high",
    },
    {
      id: "pol_block_shell",
      ws: ws1,
      name: "Block Unverified Shell & Raw Export",
      desc: "Denies dangerous unapproved tools such as raw_shell_exec across all workspace agents.",
      type: "tool_restriction",
      scope: "all_agents",
      restricted: ["raw_shell_exec", "drop_database"],
      hitl: [],
      maxTok: 20000,
      maxCost: 5.0,
      risk: "critical",
    },
    {
      id: "pol_budget_guard",
      ws: ws1,
      name: "Per-Step Token & Cost Guardrail",
      desc: "Escalates single-step execution to HITL review if estimated usage exceeds 12,000 tokens or $1.25.",
      type: "budget_cap",
      scope: "all_agents",
      restricted: [],
      hitl: [],
      maxTok: 12000,
      maxCost: 1.25,
      risk: "medium",
    },
  ];
  for (const p of policies) {
    await db.run(
      `INSERT INTO governance_policies (id, workspace_id, name, description, rule_type, target_scope, restricted_tools_json, hitl_tools_json, max_tokens_limit, max_cost_usd, risk_level, enabled, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
      [
        p.id,
        p.ws,
        p.name,
        p.desc,
        p.type,
        p.scope,
        JSON.stringify(p.restricted),
        JSON.stringify(p.hitl),
        p.maxTok,
        p.maxCost,
        p.risk,
        tOld,
        tMed,
      ],
    );
  }

  const wf1Nodes = [
    { stepKey: "plan", agentId: "agt_planner", taskTitle: "Decompose Incident Triage Plan", toolName: "decompose_goal", executionGroup: 1 },
    { stepKey: "research", agentId: "agt_research", taskTitle: "Fetch Runbooks & Telemetry Context", toolName: "query_knowledge", executionGroup: 2 },
    { stepKey: "risk_check", agentId: "agt_analyst", taskTitle: "Screen Remediation Payload", toolName: "scan_payload", executionGroup: 2 },
    { stepKey: "remediate", agentId: "agt_executor", taskTitle: "Apply Governed Production Patch", toolName: "deploy_patch", executionGroup: 3 },
  ];
  const wf2Nodes = [
    { stepKey: "ingest", agentId: "agt_research", taskTitle: "Gather Q4 Model Latency Metrics", toolName: "fetch_metrics", executionGroup: 1 },
    { stepKey: "verify", agentId: "agt_analyst", taskTitle: "Verify SLA & Policy Compliance", toolName: "verify_policy", executionGroup: 2 },
    { stepKey: "notify", agentId: "agt_executor", taskTitle: "Dispatch Executive Webhook Summary", toolName: "dispatch_webhook", executionGroup: 3 },
  ];
  const wf3Nodes = [
    { stepKey: "plan_fin", agentId: "agt_planner", taskTitle: "Plan Vendor Settlement Verification", toolName: "decompose_goal", executionGroup: 1 },
    { stepKey: "audit_fin", agentId: "agt_analyst", taskTitle: "Audit Invoice Risk Score", toolName: "score_risk", executionGroup: 2 },
    { stepKey: "payout", agentId: "agt_executor", taskTitle: "Execute Approved Vendor Payout", toolName: "execute_payout", executionGroup: 3 },
  ];

  await db.run(
    `INSERT INTO workflows (id, workspace_id, name, description, execution_mode, nodes_json, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'hybrid', ?, 'active', 'Pritam Das', ?, ?)`,
    [
      "wf_incident_triage",
      ws1,
      "Autonomous Incident Triage & Patch",
      "Hybrid sequential + parallel pipeline: plans triage, runs research & risk checks in parallel, then gates patch deployment behind HITL.",
      JSON.stringify(wf1Nodes),
      tOld,
      tMed,
    ],
  );
  await db.run(
    `INSERT INTO workflows (id, workspace_id, name, description, execution_mode, nodes_json, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'sequential', ?, 'active', 'Elena Vance', ?, ?)`,
    [
      "wf_telemetry_digest",
      ws1,
      "Daily SLA & Telemetry Compliance Digest",
      "Sequential pipeline retrieving telemetry, verifying policy thresholds, and dispatching outbound webhook summary.",
      JSON.stringify(wf2Nodes),
      tOld,
      tMed,
    ],
  );
  await db.run(
    `INSERT INTO workflows (id, workspace_id, name, description, execution_mode, nodes_json, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'sequential', ?, 'active', 'Marcus Chen', ?, ?)`,
    [
      "wf_vendor_settlement",
      ws1,
      "Governed Vendor Settlement Pipeline",
      "Evaluates invoice risk and gates vendor payout behind human approver confirmation.",
      JSON.stringify(wf3Nodes),
      tOld,
      tRecent,
    ],
  );

  const r1At = hoursAgoIso(4);
  await db.run(
    `INSERT INTO workflow_runs (id, workspace_id, workflow_id, workflow_name, trace_id, trigger_source, input_summary, status, total_tokens, estimated_cost, duration_ms, started_at, completed_at)
     VALUES ('run_seed_01', ?, 'wf_telemetry_digest', 'Daily SLA & Telemetry Compliance Digest', 'trc_seed_01_sla', 'scheduler', 'Compile 24h cluster latency & token spend audit', 'completed', 2940, 0.0042, 1180, ?, ?)`,
    [ws1, r1At, r1At],
  );
  await db.run(
    `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, output_payload, tokens_used, cost_usd, latency_ms, started_at, completed_at)
     VALUES ('stp_seed_1a', 'run_seed_01', ?, 'ingest', 1, 'agt_research', 'ScoutResearcher-02', 'Gather Q4 Model Latency Metrics', 'fetch_metrics', 1, 'completed', '{"p95LatencyMs":382,"samples":1420}', 980, 0.0005, 320, ?, ?)`,
    [ws1, r1At, r1At],
  );
  await db.run(
    `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, output_payload, tokens_used, cost_usd, latency_ms, started_at, completed_at)
     VALUES ('stp_seed_1b', 'run_seed_01', ?, 'verify', 2, 'agt_analyst', 'RiskSentinel-03', 'Verify SLA & Policy Compliance', 'verify_policy', 2, 'completed', '{"slaCompliant":true,"violations":0}', 1040, 0.0021, 410, ?, ?)`,
    [ws1, r1At, r1At],
  );
  await db.run(
    `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, output_payload, tokens_used, cost_usd, latency_ms, started_at, completed_at)
     VALUES ('stp_seed_1c', 'run_seed_01', ?, 'notify', 3, 'agt_executor', 'OpsExecutor-04', 'Dispatch Executive Webhook Summary', 'dispatch_webhook', 3, 'completed', '{"delivered":true,"httpStatus":200}', 920, 0.0016, 450, ?, ?)`,
    [ws1, r1At, r1At],
  );

  await db.run(
    `INSERT INTO agent_messages (id, run_id, workspace_id, from_agent, to_agent, message_type, summary, created_at)
     VALUES ('msg_seed_1a', 'run_seed_01', ?, 'ScoutResearcher-02', 'RiskSentinel-03', 'handoff', 'Delivered 1,420 telemetry samples (p95: 382ms) for compliance verification.', ?)`,
    [ws1, r1At],
  );
  await db.run(
    `INSERT INTO agent_messages (id, run_id, workspace_id, from_agent, to_agent, message_type, summary, created_at)
     VALUES ('msg_seed_1b', 'run_seed_01', ?, 'RiskSentinel-03', 'OpsExecutor-04', 'result', 'Policy check PASSED (0 violations); cleared for executive webhook dispatch.', ?)`,
    [ws1, r1At],
  );

  const r2At = hoursAgoIso(2);
  await db.run(
    `INSERT INTO workflow_runs (id, workspace_id, workflow_id, workflow_name, trace_id, trigger_source, input_summary, status, total_tokens, estimated_cost, duration_ms, error_message, started_at, completed_at)
     VALUES ('run_seed_02', ?, 'wf_telemetry_digest', 'Daily SLA & Telemetry Compliance Digest', 'trc_seed_02_fail', 'manual', 'Retry telemetry digest after upstream webhook gateway spike', 'failed', 1960, 0.0024, 940, 'Upstream webhook endpoint returned HTTP 503 timeout', ?, ?)`,
    [ws1, r2At, r2At],
  );
  await db.run(
    `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, output_payload, tokens_used, cost_usd, latency_ms, started_at, completed_at)
     VALUES ('stp_seed_2a', 'run_seed_02', ?, 'ingest', 1, 'agt_research', 'ScoutResearcher-02', 'Gather Q4 Model Latency Metrics', 'fetch_metrics', 1, 'completed', '{"samples":910}', 910, 0.0004, 290, ?, ?)`,
    [ws1, r2At, r2At],
  );
  await db.run(
    `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, output_payload, tokens_used, cost_usd, latency_ms, started_at, completed_at)
     VALUES ('stp_seed_2b', 'run_seed_02', ?, 'verify', 2, 'agt_analyst', 'RiskSentinel-03', 'Verify SLA & Policy Compliance', 'verify_policy', 2, 'completed', '{"slaCompliant":true}', 1050, 0.0020, 410, ?, ?)`,
    [ws1, r2At, r2At],
  );
  await db.run(
    `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, error_message, tokens_used, cost_usd, latency_ms, started_at, completed_at)
     VALUES ('stp_seed_2c', 'run_seed_02', ?, 'notify', 3, 'agt_executor', 'OpsExecutor-04', 'Dispatch Executive Webhook Summary', 'dispatch_webhook', 3, 'failed', 'Upstream webhook endpoint returned HTTP 503 timeout', 0, 0, 240, ?, ?)`,
    [ws1, r2At, r2At],
  );

  const r3At = minutesAgoIso(18);
  await db.run(
    `INSERT INTO workflow_runs (id, workspace_id, workflow_id, workflow_name, trace_id, trigger_source, input_summary, status, total_tokens, estimated_cost, duration_ms, started_at)
     VALUES ('run_seed_03', ?, 'wf_incident_triage', 'Autonomous Incident Triage & Patch', 'trc_seed_03_hitl', 'alert_webhook', 'Investigate worker pool memory spike & patch retry backoff', 'awaiting_approval', 2740, 0.0049, 890, ?)`,
    [ws1, r3At],
  );
  await db.run(
    `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, output_payload, tokens_used, cost_usd, latency_ms, started_at, completed_at)
     VALUES ('stp_seed_3a', 'run_seed_03', ?, 'plan', 1, 'agt_planner', 'PlannerPrime-01', 'Decompose Incident Triage Plan', 'decompose_goal', 1, 'completed', '{"subtasks":2}', 820, 0.0005, 290, ?, ?)`,
    [ws1, r3At, r3At],
  );
  await db.run(
    `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, output_payload, tokens_used, cost_usd, latency_ms, started_at, completed_at)
     VALUES ('stp_seed_3b', 'run_seed_03', ?, 'research', 2, 'agt_research', 'ScoutResearcher-02', 'Fetch Runbooks & Telemetry Context', 'query_knowledge', 2, 'completed', '{"runbook":"RB-402"}', 940, 0.0004, 240, ?, ?)`,
    [ws1, r3At, r3At],
  );
  await db.run(
    `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, output_payload, tokens_used, cost_usd, latency_ms, started_at, completed_at)
     VALUES ('stp_seed_3c', 'run_seed_03', ?, 'risk_check', 3, 'agt_analyst', 'RiskSentinel-03', 'Screen Remediation Payload', 'scan_payload', 2, 'completed', '{"injectionDetected":false,"risk":"medium"}', 980, 0.0040, 360, ?, ?)`,
    [ws1, r3At, r3At],
  );
  await db.run(
    `INSERT INTO workflow_steps (id, run_id, workspace_id, step_key, step_order, agent_id, agent_name, task_title, tool_name, execution_group, status, started_at)
     VALUES ('stp_seed_3d', 'run_seed_03', ?, 'remediate', 4, 'agt_executor', 'OpsExecutor-04', 'Apply Governed Production Patch', 'deploy_patch', 3, 'awaiting_approval', ?)`,
    [ws1, r3At],
  );

  await db.run(
    `INSERT INTO agent_messages (id, run_id, workspace_id, from_agent, to_agent, message_type, summary, created_at)
     VALUES ('msg_seed_3a', 'run_seed_03', ?, 'PlannerPrime-01', 'ScoutResearcher-02', 'handoff', 'Parallel group 2: retrieve RB-402 worker backoff runbook.', ?)`,
    [ws1, r3At],
  );
  await db.run(
    `INSERT INTO agent_messages (id, run_id, workspace_id, from_agent, to_agent, message_type, summary, created_at)
     VALUES ('msg_seed_3b', 'run_seed_03', ?, 'PlannerPrime-01', 'RiskSentinel-03', 'handoff', 'Parallel group 2: screen proposed backoff config against safety policies.', ?)`,
    [ws1, r3At],
  );
  await db.run(
    `INSERT INTO agent_messages (id, run_id, workspace_id, from_agent, to_agent, message_type, summary, created_at)
     VALUES ('msg_seed_3c', 'run_seed_03', ?, 'OpsExecutor-04', 'Human Governance Gate', 'approval_request', 'Paused for HITL sign-off: Apply Governed Production Patch via deploy_patch.', ?)`,
    [ws1, r3At],
  );

  await db.run(
    `INSERT INTO approvals (id, workspace_id, run_id, step_id, agent_id, agent_name, workflow_name, action_summary, tool_name, risk_level, reason, context_json, status, requested_at)
     VALUES ('apr_seed_01', ?, 'run_seed_03', 'stp_seed_3d', 'agt_executor', 'OpsExecutor-04', 'Autonomous Incident Triage & Patch', 'Apply Governed Production Patch (Worker Backoff Config v2.4)', 'deploy_patch', 'high', 'Tool "deploy_patch" requires human-in-the-loop sign-off under policy "Sensitive Action HITL Gate".', '{"traceId":"trc_seed_03_hitl","runbook":"RB-402","targetService":"worker-pool-eu"}', 'pending', ?)`,
    [ws1, r3At],
  );

  const rOldAt = hoursAgoIso(8);
  await db.run(
    `INSERT INTO approvals (id, workspace_id, run_id, step_id, agent_id, agent_name, workflow_name, action_summary, tool_name, risk_level, reason, context_json, status, reviewer_name, reviewer_notes, requested_at, reviewed_at)
     VALUES ('apr_seed_00', ?, 'run_seed_01', 'stp_seed_1c', 'agt_executor', 'OpsExecutor-04', 'Daily SLA & Telemetry Compliance Digest', 'Authorize Outbound Webhook Endpoint Rotation', 'execute_payout', 'medium', 'Sensitive action verification completed by Marcus Chen.', '{"verifiedHash":"sha256:81e9...c2a1"}', 'approved', 'Marcus Chen', 'Verified against approved vendor allowlist.', ?, ?)`,
    [ws1, rOldAt, rOldAt],
  );

  await db.run(
    `INSERT INTO telemetry_traces (id, trace_id, workspace_id, run_id, workflow_name, primary_agent, status, total_tokens, cost_usd, latency_ms, runtime_mode, started_at)
     VALUES ('tr_seed_1', 'trc_seed_01_sla', ?, 'run_seed_01', 'Daily SLA & Telemetry Compliance Digest', 'ScoutResearcher-02', 'ok', 2940, 0.0042, 1180, ?, ?)`,
    [ws1, initialMode, r1At],
  );
  await db.run(
    `INSERT INTO telemetry_traces (id, trace_id, workspace_id, run_id, workflow_name, primary_agent, status, total_tokens, cost_usd, latency_ms, runtime_mode, started_at)
     VALUES ('tr_seed_2', 'trc_seed_02_fail', ?, 'run_seed_02', 'Daily SLA & Telemetry Compliance Digest', 'OpsExecutor-04', 'error', 1960, 0.0024, 940, ?, ?)`,
    [ws1, initialMode, r2At],
  );
  await db.run(
    `INSERT INTO telemetry_traces (id, trace_id, workspace_id, run_id, workflow_name, primary_agent, status, total_tokens, cost_usd, latency_ms, runtime_mode, started_at)
     VALUES ('tr_seed_3', 'trc_seed_03_hitl', ?, 'run_seed_03', 'Autonomous Incident Triage & Patch', 'PlannerPrime-01', 'awaiting_approval', 2740, 0.0049, 890, ?, ?)`,
    [ws1, initialMode, r3At],
  );

  const spans = [
    ["spn_1", "trc_seed_01_sla", ws1, "agt_research", "ScoutResearcher-02", "fetch_metrics (ingest)", "ok", 640, 340, 0.0005, 320, r1At],
    ["spn_2", "trc_seed_01_sla", ws1, "agt_analyst", "RiskSentinel-03", "verify_policy (verify)", "ok", 710, 330, 0.0021, 410, r1At],
    ["spn_3", "trc_seed_01_sla", ws1, "agt_executor", "OpsExecutor-04", "dispatch_webhook (notify)", "ok", 590, 330, 0.0016, 450, r1At],
    ["spn_4", "trc_seed_02_fail", ws1, "agt_research", "ScoutResearcher-02", "fetch_metrics (ingest)", "ok", 600, 310, 0.0004, 290, r2At],
    ["spn_5", "trc_seed_02_fail", ws1, "agt_executor", "OpsExecutor-04", "dispatch_webhook [FAILED]", "error", 0, 0, 0, 240, r2At],
    ["spn_6", "trc_seed_03_hitl", ws1, "agt_planner", "PlannerPrime-01", "decompose_goal (plan)", "ok", 510, 310, 0.0005, 290, r3At],
    ["spn_7", "trc_seed_03_hitl", ws1, "agt_research", "ScoutResearcher-02", "query_knowledge (research)", "ok", 620, 320, 0.0004, 240, r3At],
    ["spn_8", "trc_seed_03_hitl", ws1, "agt_analyst", "RiskSentinel-03", "scan_payload (risk_check)", "ok", 650, 330, 0.0040, 360, r3At],
    ["spn_9", "trc_seed_03_hitl", ws1, "agt_executor", "OpsExecutor-04", "deploy_patch [HITL PAUSE]", "paused", 0, 0, 0, 18, r3At],
  ];
  for (const [id, tid, ws, aid, aname, sname, st, tin, tout, cost, lat, ts] of spans) {
    await db.run(
      `INSERT INTO telemetry_spans (id, trace_id, workspace_id, agent_id, agent_name, span_name, status, tokens_in, tokens_out, cost_usd, latency_ms, detail_json, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?)`,
      [id, tid, ws, aid, aname, sname, st, tin, tout, cost, lat, ts],
    );
  }

  const logs = [
    ["log_1", ws1, "trc_seed_01_sla", "run_seed_01", "OpsExecutor-04", "info", "step.completed", "Delivered executive SLA compliance digest webhook (HTTP 200).", r1At],
    ["log_2", ws1, "trc_seed_02_fail", "run_seed_02", "OpsExecutor-04", "error", "step.failed", "Upstream webhook endpoint returned HTTP 503 timeout during retry window.", r2At],
    ["log_3", ws1, "trc_seed_03_hitl", "run_seed_03", "RiskSentinel-03", "info", "step.completed", "Prompt injection scan passed with 0 adversarial signals.", r3At],
    ["log_4", ws1, "trc_seed_03_hitl", "run_seed_03", "OpsExecutor-04", "warn", "hitl.requested", "Execution paused awaiting human approval (apr_seed_01) for deploy_patch.", r3At],
  ];
  for (const [id, ws, tid, rid, aname, lvl, ev, msg, ts] of logs) {
    await db.run(
      `INSERT INTO execution_logs (id, workspace_id, trace_id, run_id, agent_name, level, event_type, message, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '{}', ?)`,
      [id, ws, tid, rid, aname, lvl, ev, msg, ts],
    );
  }

  await db.run(
    `INSERT INTO policy_alerts (id, workspace_id, policy_id, policy_name, agent_id, agent_name, severity, title, detail, status, created_at)
     VALUES ('alt_seed_1', ?, 'pol_hitl_sensitive', 'Sensitive Action HITL Gate', 'agt_executor', 'OpsExecutor-04', 'high', 'Production patch gated for human approval', 'Agent attempted deploy_patch in Autonomous Incident Triage & Patch; escalated to approver queue.', 'open', ?)`,
    [ws1, r3At],
  );
  await db.run(
    `INSERT INTO policy_alerts (id, workspace_id, policy_id, policy_name, agent_id, agent_name, severity, title, detail, status, created_at)
     VALUES ('alt_seed_2', ?, 'pol_block_shell', 'Block Unverified Shell & Raw Export', 'agt_research', 'ScoutResearcher-02', 'medium', 'Blocked prompt-shaped metadata snippet', 'RiskSentinel-03 sanitized instruction-like string from retrieved document before handoff.', 'resolved', ?)`,
    [ws1, r1At],
  );

  await appendAuditEvent({
    workspaceId: ws1,
    actorType: "system",
    actorName: "AgentProofBootstrap",
    action: "workspace.initialized",
    resourceType: "workspace",
    resourceId: ws1,
    outcome: "allow",
    detail: { agentsSeeded: 5, policiesSeeded: 3 },
    createdAt: tOld,
  });
  await appendAuditEvent({
    workspaceId: ws1,
    actorType: "agent",
    actorName: "OpsExecutor-04",
    action: "workflow.completed",
    resourceType: "workflow_run",
    resourceId: "run_seed_01",
    outcome: "allow",
    detail: { workflow: "Daily SLA & Telemetry Compliance Digest", tokens: 2940 },
    createdAt: r1At,
  });
  await appendAuditEvent({
    workspaceId: ws1,
    actorType: "agent",
    actorName: "OpsExecutor-04",
    action: "approval.requested",
    resourceType: "approval",
    resourceId: "apr_seed_01",
    outcome: "info",
    detail: { tool: "deploy_patch", riskLevel: "high" },
    createdAt: r3At,
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedDatabase()
    .then(() => console.log("AgentProof database seeded."))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
