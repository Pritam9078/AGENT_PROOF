export type PolicyDecision = "ALLOW" | "REQUIRE_APPROVAL" | "DENY";
export type RiskLevel = "low" | "medium" | "high" | "critical";

export interface AgentProfile {
  id: string;
  name: string;
  status: string;
  tools: string[];
  maxTokensPerRun: number;
  costLimitUsd: number;
}

export interface PolicyRule {
  id: string;
  name: string;
  ruleType: "tool_restriction" | "hitl_gate" | "budget_cap" | "rate_guard";
  targetScope: string;
  restrictedTools: string[];
  hitlTools: string[];
  maxTokensLimit: number;
  maxCostUsd: number;
  riskLevel: RiskLevel;
  enabled: boolean;
}

export interface EvaluationInput {
  agent: AgentProfile;
  toolName: string;
  estimatedTokens: number;
  estimatedCostUsd: number;
  policies: PolicyRule[];
}

export interface EvaluationResult {
  decision: PolicyDecision;
  riskLevel: RiskLevel;
  reasonCodes: string[];
  message: string;
  matchedPolicyId: string | null;
  matchedPolicyName: string | null;
}

/**
 * Pure deterministic governance evaluation engine.
 * Evaluates agent lifecycle state, tool allowlists, budget ceilings, and HITL gates.
 * Simulation/LLM outputs never bypass or override this evaluation.
 */
export function evaluateExecutionPolicy(input: EvaluationInput): EvaluationResult {
  const { agent, toolName, estimatedTokens, estimatedCostUsd, policies } = input;

  if (agent.status !== "active") {
    return {
      decision: "DENY",
      riskLevel: "high",
      reasonCodes: ["AGENT_NOT_ACTIVE"],
      message: `Agent "${agent.name}" is currently ${agent.status} and cannot execute tasks.`,
      matchedPolicyId: null,
      matchedPolicyName: "Agent Lifecycle Guard",
    };
  }

  if (!agent.tools.includes(toolName)) {
    return {
      decision: "DENY",
      riskLevel: "high",
      reasonCodes: ["TOOL_NOT_ALLOWLISTED"],
      message: `Tool "${toolName}" is outside agent "${agent.name}" permitted tool allowlist.`,
      matchedPolicyId: null,
      matchedPolicyName: "Agent Tool Allowlist",
    };
  }

  if (estimatedTokens > agent.maxTokensPerRun || estimatedCostUsd > agent.costLimitUsd) {
    return {
      decision: "DENY",
      riskLevel: "high",
      reasonCodes: ["AGENT_BUDGET_EXCEEDED"],
      message: `Estimated usage (${estimatedTokens} tok / $${estimatedCostUsd.toFixed(4)}) exceeds agent ceiling (${agent.maxTokensPerRun} tok / $${agent.costLimitUsd.toFixed(2)}).`,
      matchedPolicyId: null,
      matchedPolicyName: "Agent Resource Cap",
    };
  }

  const activePolicies = policies.filter((p) => {
    if (!p.enabled) return false;
    return p.targetScope === "all_agents" || p.targetScope === agent.id || p.targetScope === agent.name;
  });

  // 1. Check hard tool restrictions first
  for (const pol of activePolicies) {
    if (pol.ruleType === "tool_restriction" && pol.restrictedTools.includes(toolName)) {
      return {
        decision: "DENY",
        riskLevel: pol.riskLevel,
        reasonCodes: ["POLICY_TOOL_BLOCKED"],
        message: `Policy "${pol.name}" blocks execution of tool "${toolName}".`,
        matchedPolicyId: pol.id,
        matchedPolicyName: pol.name,
      };
    }
  }

  // 2. Check workspace budget caps
  for (const pol of activePolicies) {
    if (pol.ruleType === "budget_cap" && (estimatedTokens > pol.maxTokensLimit || estimatedCostUsd > pol.maxCostUsd)) {
      return {
        decision: "REQUIRE_APPROVAL",
        riskLevel: pol.riskLevel === "low" ? "medium" : pol.riskLevel,
        reasonCodes: ["BUDGET_THRESHOLD_HITL"],
        message: `Estimated step cost ($${estimatedCostUsd.toFixed(4)} / ${estimatedTokens} tok) triggers human approval under "${pol.name}".`,
        matchedPolicyId: pol.id,
        matchedPolicyName: pol.name,
      };
    }
  }

  // 3. Check HITL sensitive-tool gates
  for (const pol of activePolicies) {
    if (pol.ruleType === "hitl_gate" && pol.hitlTools.includes(toolName)) {
      return {
        decision: "REQUIRE_APPROVAL",
        riskLevel: pol.riskLevel,
        reasonCodes: ["SENSITIVE_TOOL_HITL"],
        message: `Tool "${toolName}" requires human-in-the-loop sign-off under policy "${pol.name}".`,
        matchedPolicyId: pol.id,
        matchedPolicyName: pol.name,
      };
    }
  }

  return {
    decision: "ALLOW",
    riskLevel: "low",
    reasonCodes: ["POLICY_PASSED"],
    message: "All deterministic governance policies satisfied.",
    matchedPolicyId: null,
    matchedPolicyName: null,
  };
}
