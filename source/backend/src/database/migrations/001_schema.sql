-- AgentProof Unified Multi-Agent Orchestration, Observability & Governance Schema

CREATE TABLE IF NOT EXISTS workspaces (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  environment TEXT NOT NULL DEFAULT 'production',
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_users (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  email        TEXT NOT NULL,
  role         TEXT NOT NULL DEFAULT 'operator', -- admin | operator | approver | auditor
  status       TEXT NOT NULL DEFAULT 'active',
  created_at   TEXT NOT NULL,
  UNIQUE(workspace_id, email)
);

CREATE TABLE IF NOT EXISTS agents (
  id               TEXT PRIMARY KEY,
  workspace_id     TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  role_title       TEXT NOT NULL,
  description      TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'active',   -- active | paused | stopped | degraded
  health           TEXT NOT NULL DEFAULT 'healthy',  -- healthy | degraded | offline
  version          TEXT NOT NULL DEFAULT 'v1.0.0',
  model_provider   TEXT NOT NULL DEFAULT 'simulator',
  model_name       TEXT NOT NULL DEFAULT 'gpt-4o-mini',
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  tools_json       TEXT NOT NULL DEFAULT '[]',
  max_tokens_per_run INTEGER NOT NULL DEFAULT 8000,
  cost_limit_usd   REAL NOT NULL DEFAULT 1.50,
  avg_latency_ms   INTEGER NOT NULL DEFAULT 0,
  success_rate     REAL NOT NULL DEFAULT 100.0,
  total_runs       INTEGER NOT NULL DEFAULT 0,
  last_heartbeat   TEXT NOT NULL,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_versions (
  id               TEXT PRIMARY KEY,
  agent_id         TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  version          TEXT NOT NULL,
  model_provider   TEXT NOT NULL,
  model_name       TEXT NOT NULL,
  changelog        TEXT NOT NULL,
  created_by       TEXT NOT NULL,
  created_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workflows (
  id             TEXT PRIMARY KEY,
  workspace_id   TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL,
  execution_mode TEXT NOT NULL DEFAULT 'sequential', -- sequential | parallel | hybrid
  nodes_json     TEXT NOT NULL DEFAULT '[]',         -- [{ stepKey, agentId, task, tool, mode, dependsOn }]
  status         TEXT NOT NULL DEFAULT 'active',
  created_by     TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workflow_runs (
  id               TEXT PRIMARY KEY,
  workspace_id     TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  workflow_id      TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  workflow_name    TEXT NOT NULL,
  trace_id         TEXT NOT NULL,
  trigger_source   TEXT NOT NULL DEFAULT 'manual',
  input_summary    TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'running', -- running | awaiting_approval | completed | failed | cancelled
  total_tokens     INTEGER NOT NULL DEFAULT 0,
  estimated_cost   REAL NOT NULL DEFAULT 0,
  duration_ms      INTEGER NOT NULL DEFAULT 0,
  error_message    TEXT,
  started_at       TEXT NOT NULL,
  completed_at     TEXT
);

CREATE TABLE IF NOT EXISTS workflow_steps (
  id              TEXT PRIMARY KEY,
  run_id          TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  workspace_id    TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  step_key        TEXT NOT NULL,
  step_order      INTEGER NOT NULL,
  agent_id        TEXT NOT NULL REFERENCES agents(id),
  agent_name      TEXT NOT NULL,
  task_title      TEXT NOT NULL,
  tool_name       TEXT NOT NULL,
  execution_group INTEGER NOT NULL DEFAULT 1,
  status          TEXT NOT NULL DEFAULT 'pending', -- pending | running | awaiting_approval | completed | failed | blocked
  input_payload   TEXT NOT NULL DEFAULT '{}',
  output_payload  TEXT NOT NULL DEFAULT '{}',
  tokens_used     INTEGER NOT NULL DEFAULT 0,
  cost_usd        REAL NOT NULL DEFAULT 0,
  latency_ms      INTEGER NOT NULL DEFAULT 0,
  error_message   TEXT,
  started_at      TEXT,
  completed_at    TEXT
);

CREATE TABLE IF NOT EXISTS agent_messages (
  id           TEXT PRIMARY KEY,
  run_id       TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  from_agent   TEXT NOT NULL,
  to_agent     TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'handoff', -- handoff | context | critique | approval_request | result
  summary      TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS telemetry_traces (
  id             TEXT PRIMARY KEY,
  trace_id       TEXT NOT NULL UNIQUE,
  workspace_id   TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id         TEXT,
  workflow_name  TEXT NOT NULL,
  primary_agent  TEXT NOT NULL,
  status         TEXT NOT NULL, -- ok | error | awaiting_approval
  total_tokens   INTEGER NOT NULL DEFAULT 0,
  cost_usd       REAL NOT NULL DEFAULT 0,
  latency_ms     INTEGER NOT NULL DEFAULT 0,
  runtime_mode   TEXT NOT NULL DEFAULT 'simulator',
  started_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS telemetry_spans (
  id           TEXT PRIMARY KEY,
  trace_id     TEXT NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id     TEXT NOT NULL,
  agent_name   TEXT NOT NULL,
  span_name    TEXT NOT NULL,
  status       TEXT NOT NULL, -- ok | error | paused
  tokens_in    INTEGER NOT NULL DEFAULT 0,
  tokens_out   INTEGER NOT NULL DEFAULT 0,
  cost_usd     REAL NOT NULL DEFAULT 0,
  latency_ms   INTEGER NOT NULL DEFAULT 0,
  detail_json  TEXT NOT NULL DEFAULT '{}',
  started_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS execution_logs (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  trace_id     TEXT NOT NULL,
  run_id       TEXT,
  agent_name   TEXT NOT NULL,
  level        TEXT NOT NULL DEFAULT 'info', -- info | warn | error
  event_type   TEXT NOT NULL,
  message      TEXT NOT NULL,
  meta_json    TEXT NOT NULL DEFAULT '{}',
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS governance_policies (
  id                  TEXT PRIMARY KEY,
  workspace_id        TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  description         TEXT NOT NULL,
  rule_type           TEXT NOT NULL, -- tool_restriction | hitl_gate | budget_cap | rate_guard
  target_scope        TEXT NOT NULL DEFAULT 'all_agents',
  restricted_tools_json TEXT NOT NULL DEFAULT '[]',
  hitl_tools_json     TEXT NOT NULL DEFAULT '[]',
  max_tokens_limit    INTEGER NOT NULL DEFAULT 15000,
  max_cost_usd        REAL NOT NULL DEFAULT 2.0,
  risk_level          TEXT NOT NULL DEFAULT 'medium', -- low | medium | high | critical
  enabled             INTEGER NOT NULL DEFAULT 1,
  version             INTEGER NOT NULL DEFAULT 1,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS policy_alerts (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  policy_id    TEXT,
  policy_name  TEXT NOT NULL,
  agent_id     TEXT,
  agent_name   TEXT NOT NULL,
  severity     TEXT NOT NULL, -- low | medium | high | critical
  title        TEXT NOT NULL,
  detail       TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'open', -- open | acknowledged | resolved
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approvals (
  id              TEXT PRIMARY KEY,
  workspace_id    TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id          TEXT NOT NULL,
  step_id         TEXT NOT NULL,
  agent_id        TEXT NOT NULL,
  agent_name      TEXT NOT NULL,
  workflow_name   TEXT NOT NULL,
  action_summary  TEXT NOT NULL,
  tool_name       TEXT NOT NULL,
  risk_level      TEXT NOT NULL, -- low | medium | high | critical
  reason          TEXT NOT NULL,
  context_json    TEXT NOT NULL DEFAULT '{}',
  status          TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  reviewer_name   TEXT,
  reviewer_notes  TEXT,
  requested_at    TEXT NOT NULL,
  reviewed_at     TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  seq          INTEGER NOT NULL,
  actor_type   TEXT NOT NULL, -- user | agent | system
  actor_name   TEXT NOT NULL,
  action       TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id  TEXT NOT NULL,
  outcome      TEXT NOT NULL, -- allow | deny | info
  detail_json  TEXT NOT NULL DEFAULT '{}',
  prev_hash    TEXT NOT NULL,
  event_hash   TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_settings (
  workspace_id         TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  provider_mode        TEXT NOT NULL DEFAULT 'simulator', -- simulator | groq | openai_compat
  default_model        TEXT NOT NULL DEFAULT 'openai/gpt-oss-20b',
  api_endpoint         TEXT NOT NULL DEFAULT 'https://api.groq.com/openai/v1',
  hitl_auto_escalate   INTEGER NOT NULL DEFAULT 1,
  notify_on_failure    INTEGER NOT NULL DEFAULT 1,
  notify_on_policy_hit INTEGER NOT NULL DEFAULT 1,
  notify_on_approval   INTEGER NOT NULL DEFAULT 1,
  retention_days       INTEGER NOT NULL DEFAULT 90,
  updated_at           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_credentials (
  user_id       TEXT PRIMARY KEY REFERENCES workspace_users(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  salt          TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id           TEXT PRIMARY KEY,
  token_hash   TEXT NOT NULL UNIQUE,
  user_id      TEXT NOT NULL REFERENCES workspace_users(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  expires_at   TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS guardrail_scans (
  id            TEXT PRIMARY KEY,
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id        TEXT,
  source        TEXT NOT NULL, -- workflow_input | sandbox | a2a
  verdict       TEXT NOT NULL, -- clean | flagged | blocked
  risk_level    TEXT NOT NULL, -- low | medium | high | critical
  findings_json TEXT NOT NULL DEFAULT '[]',
  input_preview TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS eval_runs (
  id                   TEXT PRIMARY KEY,
  workspace_id         TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  scenario_name        TEXT NOT NULL,
  prompt               TEXT NOT NULL,
  baseline_agent_id    TEXT NOT NULL,
  baseline_agent_name  TEXT NOT NULL,
  baseline_model       TEXT NOT NULL,
  candidate_agent_id   TEXT NOT NULL,
  candidate_agent_name TEXT NOT NULL,
  candidate_model      TEXT NOT NULL,
  baseline_score       INTEGER NOT NULL,
  candidate_score      INTEGER NOT NULL,
  baseline_latency_ms  INTEGER NOT NULL,
  candidate_latency_ms INTEGER NOT NULL,
  baseline_tokens      INTEGER NOT NULL,
  candidate_tokens     INTEGER NOT NULL,
  winner               TEXT NOT NULL, -- baseline | candidate | tie
  detail_json          TEXT NOT NULL DEFAULT '{}',
  created_by           TEXT NOT NULL,
  created_at           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_webhooks (
  workspace_id    TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  webhook_url     TEXT NOT NULL DEFAULT '',
  enabled         INTEGER NOT NULL DEFAULT 0,
  on_failure      INTEGER NOT NULL DEFAULT 1,
  on_policy_block INTEGER NOT NULL DEFAULT 1,
  on_hitl         INTEGER NOT NULL DEFAULT 1,
  last_status     TEXT,
  last_sent_at    TEXT,
  updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_pqc_keys (
  workspace_id       TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  kem_public_key     TEXT NOT NULL,
  kem_secret_key_enc TEXT NOT NULL,
  dsa_public_key     TEXT NOT NULL,
  dsa_secret_key_enc TEXT NOT NULL,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS blockchain_anchors (
  id                    TEXT PRIMARY KEY,
  workspace_id          TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  anchor_kind           TEXT NOT NULL,
  commitment            TEXT NOT NULL,
  subject_commitment    TEXT NOT NULL,
  pqc_digest_commitment TEXT NOT NULL,
  sha256_head           TEXT NOT NULL,
  sha3_head             TEXT NOT NULL,
  record_count          INTEGER NOT NULL DEFAULT 0,
  tx_hash               TEXT NOT NULL,
  block_number          INTEGER NOT NULL,
  chain_id              TEXT NOT NULL,
  contract_address      TEXT,
  simulated             INTEGER NOT NULL DEFAULT 1,
  anchored_by           TEXT NOT NULL,
  created_at            TEXT NOT NULL
);
