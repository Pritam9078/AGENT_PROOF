export type RoleName = "admin" | "operator" | "approver" | "auditor";
export type Severity = "critical" | "high" | "medium" | "low" | "info";

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  environment: string;
}

export interface AgentItem {
  id: string;
  workspaceId: string;
  name: string;
  roleTitle: string;
  description: string;
  status: "active" | "paused" | "stopped" | "degraded";
  health: "healthy" | "degraded" | "offline";
  version: string;
  modelProvider: string;
  modelName: string;
  capabilities: string[];
  tools: string[];
  maxTokensPerRun: number;
  costLimitUsd: number;
  avgLatencyMs: number;
  successRate: number;
  totalRuns: number;
  lastHeartbeat: string;
  createdAt: string;
  updatedAt: string;
  versions?: Array<{
    id: string;
    version: string;
    model_provider: string;
    model_name: string;
    changelog: string;
    created_by: string;
    created_at: string;
  }>;
  recentSteps?: any[];
}

export interface WorkflowNodeDef {
  stepKey: string;
  agentId: string;
  taskTitle: string;
  toolName: string;
  executionGroup: number;
  simulateFailure?: boolean;
}

export interface WorkflowDef {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  execution_mode: "sequential" | "parallel" | "hybrid";
  nodes: WorkflowNodeDef[];
  status: string;
  created_by: string;
  updated_at: string;
}

export interface WorkflowRun {
  id: string;
  workflow_id: string;
  workflow_name: string;
  trace_id: string;
  trigger_source: string;
  input_summary: string;
  status: "running" | "awaiting_approval" | "completed" | "failed" | "cancelled";
  total_tokens: number;
  estimated_cost: number;
  duration_ms: number;
  error_message?: string | null;
  started_at: string;
  completed_at?: string | null;
  steps: Array<{
    id: string;
    step_key: string;
    step_order: number;
    agent_id: string;
    agent_name: string;
    task_title: string;
    tool_name: string;
    execution_group: number;
    status: string;
    tokens_used: number;
    cost_usd: number;
    latency_ms: number;
    error_message?: string | null;
    output?: Record<string, unknown>;
  }>;
  messages: Array<{
    id: string;
    from_agent: string;
    to_agent: string;
    message_type: string;
    summary: string;
    created_at: string;
  }>;
}

export interface ApprovalItem {
  id: string;
  run_id: string;
  step_id: string;
  agent_id: string;
  agent_name: string;
  workflow_name: string;
  action_summary: string;
  tool_name: string;
  risk_level: Severity;
  reason: string;
  context: Record<string, unknown>;
  status: "pending" | "approved" | "rejected";
  reviewer_name?: string | null;
  reviewer_notes?: string | null;
  requested_at: string;
  reviewed_at?: string | null;
}

export interface PolicyItem {
  id: string;
  name: string;
  description: string;
  ruleType: "tool_restriction" | "hitl_gate" | "budget_cap" | "rate_guard";
  targetScope: string;
  restrictedTools: string[];
  hitlTools: string[];
  maxTokensLimit: number;
  maxCostUsd: number;
  riskLevel: Severity;
  enabled: boolean;
  version: number;
  updatedAt: string;
}
