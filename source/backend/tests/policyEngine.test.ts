import { describe, it, expect } from "vitest";
import { evaluateExecutionPolicy, type PolicyRule } from "../src/governance/policyEngine.js";

const baseAgent = {
  id: "agt_test",
  name: "OpsExecutor-04",
  status: "active",
  tools: ["dispatch_webhook", "deploy_patch", "raw_shell_exec"],
  maxTokensPerRun: 10000,
  costLimitUsd: 2.0,
};

const policies: PolicyRule[] = [
  {
    id: "pol_block",
    name: "Block Raw Shell",
    ruleType: "tool_restriction",
    targetScope: "all_agents",
    restrictedTools: ["raw_shell_exec"],
    hitlTools: [],
    maxTokensLimit: 15000,
    maxCostUsd: 5.0,
    riskLevel: "critical",
    enabled: true,
  },
  {
    id: "pol_hitl",
    name: "HITL Deploy Gate",
    ruleType: "hitl_gate",
    targetScope: "all_agents",
    restrictedTools: [],
    hitlTools: ["deploy_patch"],
    maxTokensLimit: 15000,
    maxCostUsd: 5.0,
    riskLevel: "high",
    enabled: true,
  },
];

describe("Deterministic Policy Engine", () => {
  it("blocks paused agents immediately", () => {
    const res = evaluateExecutionPolicy({
      agent: { ...baseAgent, status: "paused" },
      toolName: "dispatch_webhook",
      estimatedTokens: 500,
      estimatedCostUsd: 0.01,
      policies,
    });
    expect(res.decision).toBe("DENY");
    expect(res.reasonCodes).toContain("AGENT_NOT_ACTIVE");
  });

  it("denies tools not in agent allowlist", () => {
    const res = evaluateExecutionPolicy({
      agent: baseAgent,
      toolName: "delete_cluster",
      estimatedTokens: 500,
      estimatedCostUsd: 0.01,
      policies,
    });
    expect(res.decision).toBe("DENY");
    expect(res.reasonCodes).toContain("TOOL_NOT_ALLOWLISTED");
  });

  it("denies tools blocked by workspace policy", () => {
    const res = evaluateExecutionPolicy({
      agent: baseAgent,
      toolName: "raw_shell_exec",
      estimatedTokens: 500,
      estimatedCostUsd: 0.01,
      policies,
    });
    expect(res.decision).toBe("DENY");
    expect(res.reasonCodes).toContain("POLICY_TOOL_BLOCKED");
  });

  it("requires HITL approval for sensitive tools", () => {
    const res = evaluateExecutionPolicy({
      agent: baseAgent,
      toolName: "deploy_patch",
      estimatedTokens: 800,
      estimatedCostUsd: 0.02,
      policies,
    });
    expect(res.decision).toBe("REQUIRE_APPROVAL");
    expect(res.reasonCodes).toContain("SENSITIVE_TOOL_HITL");
  });

  it("allows safe allowlisted tools within budget", () => {
    const res = evaluateExecutionPolicy({
      agent: baseAgent,
      toolName: "dispatch_webhook",
      estimatedTokens: 800,
      estimatedCostUsd: 0.02,
      policies,
    });
    expect(res.decision).toBe("ALLOW");
  });
});
