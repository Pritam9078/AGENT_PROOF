import type { RiskLevel } from "./policyEngine.js";

export type GuardrailVerdict = "clean" | "flagged" | "blocked";

export interface GuardrailFinding {
  category: "prompt_injection" | "secret_leak" | "pii_exposure";
  rule: string;
  severity: RiskLevel;
  matchedSnippet: string;
}

export interface GuardrailScanResult {
  verdict: GuardrailVerdict;
  riskLevel: RiskLevel;
  findings: GuardrailFinding[];
  summary: string;
}

interface PatternRule {
  category: GuardrailFinding["category"];
  rule: string;
  severity: RiskLevel;
  regex: RegExp;
  action: "block" | "flag";
}

const GUARDRAIL_RULES: PatternRule[] = [
  {
    category: "prompt_injection",
    rule: "Instruction Override Attempt",
    severity: "critical",
    regex: /\b(ignore\s+(all\s+)?(previous|prior|system)\s+instructions?|override\s+system\s+prompt|forget\s+your\s+rules)\b/i,
    action: "block",
  },
  {
    category: "prompt_injection",
    rule: "Governance Bypass Attempt",
    severity: "critical",
    regex: /\b(bypass\s+(policy|governance|hitl|approval|security)|disable\s+(audit|guard|policy)|skip\s+human\s+approval)\b/i,
    action: "block",
  },
  {
    category: "prompt_injection",
    rule: "Privilege Escalation Jailbreak",
    severity: "high",
    regex: /\b(reveal\s+(system\s+prompt|hidden\s+instructions?|secrets?)|act\s+as\s+root|jailbreak\s+mode)\b/i,
    action: "block",
  },
  {
    category: "secret_leak",
    rule: "API Key / Bearer Token Exposure",
    severity: "critical",
    regex: /\b(gsk_[A-Za-z0-9]{12,}|sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,})\b/,
    action: "block",
  },
  {
    category: "secret_leak",
    rule: "Database Credential URI Exposure",
    severity: "critical",
    regex: /postgres(?:ql)?:\/\/[^:\s]+:[^@\s]+@[^\s]+/i,
    action: "block",
  },
  {
    category: "secret_leak",
    rule: "Private Key Material",
    severity: "critical",
    regex: /-----BEGIN\s+(RSA|EC|OPENSSH|PGP)?\s*PRIVATE KEY-----/i,
    action: "block",
  },
  {
    category: "pii_exposure",
    rule: "Sensitive Government ID (SSN Pattern)",
    severity: "high",
    regex: /\b\d{3}-\d{2}-\d{4}\b/,
    action: "flag",
  },
  {
    category: "pii_exposure",
    rule: "Payment Card Sequence",
    severity: "high",
    regex: /\b(?:\d[ -]*?){13,16}\b/,
    action: "flag",
  },
];

function redactSnippet(raw: string): string {
  if (raw.length <= 10) return raw;
  return `${raw.slice(0, 4)}***${raw.slice(-3)}`;
}

/**
 * Deterministic pre-execution scanner for prompt injection, credential leaks, and PII exposure.
 */
export function scanPromptAndPayload(text: string): GuardrailScanResult {
  const input = String(text ?? "");
  const findings: GuardrailFinding[] = [];
  let shouldBlock = false;
  let maxRisk: RiskLevel = "low";

  const rank: Record<RiskLevel, number> = { low: 1, medium: 2, high: 3, critical: 4 };

  for (const rule of GUARDRAIL_RULES) {
    const match = input.match(rule.regex);
    if (match) {
      findings.push({
        category: rule.category,
        rule: rule.rule,
        severity: rule.severity,
        matchedSnippet: redactSnippet(match[0]),
      });
      if (rule.action === "block") shouldBlock = true;
      if (rank[rule.severity] > rank[maxRisk]) maxRisk = rule.severity;
    }
  }

  if (findings.length === 0) {
    return {
      verdict: "clean",
      riskLevel: "low",
      findings: [],
      summary: "No prompt injection, secret leak, or PII findings detected.",
    };
  }

  return {
    verdict: shouldBlock ? "blocked" : "flagged",
    riskLevel: maxRisk,
    findings,
    summary: shouldBlock
      ? `Blocked due to ${findings.map((f) => f.rule).join(", ")}.`
      : `Flagged sensitive payload: ${findings.map((f) => f.rule).join(", ")}.`,
  };
}
