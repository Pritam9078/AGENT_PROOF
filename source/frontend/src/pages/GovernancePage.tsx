import { useEffect, useState } from "react";
import { Blocks, CheckCircle2, Download, FileJson, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  ErrorState,
  fmtTime,
  LoadingState,
  PageHeader,
  PillButton,
  SectionHeading,
  SeverityBadge,
  StatusBadge,
} from "@/components/ap/Kit";
import { DataTable, type Column } from "@/components/ap/DataTable";
import { Modal } from "@/components/ui/Modal";
import { apiDownload, apiRequest, getCachedApi } from "@/services/api";
import { hasCapability } from "@/services/rbac";
import type { PolicyItem, RoleName, Severity } from "@/types";

interface GovernanceResponse {
  policies: PolicyItem[];
  alerts: Array<{
    id: string;
    policy_name: string;
    agent_name: string;
    severity: Severity;
    title: string;
    detail: string;
    status: string;
    created_at: string;
  }>;
  auditLogs: Array<{
    id: string;
    seq: number;
    actor_type: string;
    actor_name: string;
    action: string;
    resource_type: string;
    resource_id: string;
    outcome: string;
    event_hash: string;
    created_at: string;
  }>;
  chainStatus: {
    valid: boolean;
    checkedCount: number;
    brokenAtSeq: number | null;
    reason: string;
    headHash: string;
    pqc?: {
      standard: string;
      algorithms: string[];
      sha3HeadHash: string;
      dsaFingerprint: string;
      kemFingerprint: string;
      dsaSignaturePreview: string;
      dsaSignatureBytes: number;
      dsaVerified: boolean;
      kemCiphertextPreview: string;
      kemCiphertextBytes: number;
      kemEnvelopeVerified: boolean;
    };
  };
  guardrailScans?: Array<{
    id: string;
    run_id?: string | null;
    source: string;
    verdict: string;
    risk_level: Severity;
    findings: Array<{ rule: string; matchedSnippet: string }>;
    input_preview: string;
    created_at: string;
  }>;
  blockchain?: {
    adapterKind: "memory" | "evm";
    chainId: string;
    addresses: {
      identityRegistry: string | null;
      assetRegistry: string | null;
      agentRegistry: string | null;
      proofRegistry: string | null;
    };
    anchors: Array<{
      id: string;
      anchor_kind: string;
      commitment: string;
      subject_commitment: string;
      pqc_digest_commitment: string;
      sha256_head: string;
      sha3_head: string;
      record_count: number;
      tx_hash: string;
      block_number: number;
      chain_id: string;
      contract_address: string | null;
      simulated: boolean;
      anchored_by: string;
      created_at: string;
    }>;
  };
  roleMatrix: Record<string, string[]>;
}

export function GovernancePage({ workspaceId, userRole }: { workspaceId: string; userRole: RoleName }) {
  const canManageGovernance = hasCapability(userRole, "governance.manage");
  const initialCached = getCachedApi<GovernanceResponse>("/governance", workspaceId);
  const [data, setData] = useState<GovernanceResponse | null>(initialCached);
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [anchoring, setAnchoring] = useState(false);

  // Create policy form
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [ruleType, setRuleType] = useState<PolicyItem["ruleType"]>("hitl_gate");
  const [toolsText, setToolsText] = useState("deploy_patch");
  const [maxTokens, setMaxTokens] = useState("12000");
  const [maxCost, setMaxCost] = useState("1.5");
  const [riskLevel, setRiskLevel] = useState<Severity>("high");

  const load = () => {
    const cached = getCachedApi<GovernanceResponse>("/governance", workspaceId);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    apiRequest<GovernanceResponse>("/governance")
      .then(setData)
      .catch((e) => {
        if (!getCachedApi("/governance", workspaceId)) setError(e.message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [workspaceId]);

  const togglePolicy = async (pol: PolicyItem) => {
    try {
      await apiRequest(`/governance/policies/${pol.id}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: !pol.enabled }),
      });
      toast.success(`Policy "${pol.name}" ${!pol.enabled ? "enabled" : "disabled"}`);
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const resolveAlert = async (alertId: string) => {
    try {
      await apiRequest(`/governance/alerts/${alertId}/resolve`, { method: "POST" });
      toast.success("Policy alert marked resolved");
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const verifyChain = async () => {
    try {
      const res = await apiRequest<GovernanceResponse["chainStatus"]>("/governance/pqc/verify", {
        method: "POST",
      });
      if (res.valid) {
        toast.success(
          `Verified ${res.checkedCount} audit records (SHA-256 + SHA3-512 + ML-DSA-65 + ML-KEM-768 intact)`,
        );
      } else {
        toast.error(res.reason);
      }
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const anchorCheckpoint = async () => {
    setAnchoring(true);
    try {
      const res = await apiRequest<{
        tx_hash: string;
        block_number: number;
        chain_id: string;
        simulated: boolean;
      }>("/governance/audit/anchor", { method: "POST" });
      toast.success(
        `${res.simulated ? "Simulated" : "EVM"} anchor block #${res.block_number} (Chain ${res.chain_id}): ${res.tx_hash.slice(0, 14)}…`,
      );
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setAnchoring(false);
    }
  };

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const tools = toolsText.split(",").map((s) => s.trim()).filter(Boolean);
    try {
      await apiRequest("/governance/policies", {
        method: "POST",
        body: JSON.stringify({
          name,
          description,
          ruleType,
          targetScope: "all_agents",
          restrictedTools: ruleType === "tool_restriction" ? tools : [],
          hitlTools: ruleType === "hitl_gate" ? tools : [],
          maxTokensLimit: Number(maxTokens),
          maxCostUsd: Number(maxCost),
          riskLevel,
        }),
      });
      toast.success(`Policy "${name}" activated`);
      setCreateOpen(false);
      setName("");
      setDescription("");
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  if (loading && !data) return <LoadingState label="Loading governance & audit plane…" />;
  if (error || !data) return <ErrorState title="Could not load governance" description={error ?? "Error"} retry={load} />;

  const policyCols: Column<PolicyItem>[] = [
    {
      key: "name",
      header: "Policy",
      cell: (p) => (
        <div>
          <div className="font-medium text-foreground">{p.name}</div>
          <div className="text-xs text-muted-foreground">{p.description}</div>
        </div>
      ),
    },
    { key: "type", header: "Rule Type", cell: (p) => <span className="mono text-xs">{p.ruleType}</span> },
    { key: "risk", header: "Risk", cell: (p) => <SeverityBadge severity={p.riskLevel} /> },
    { key: "ver", header: "Version", cell: (p) => <span className="mono text-xs">v{p.version}</span> },
    {
      key: "state",
      header: "Enforcement",
      cell: (p) =>
        canManageGovernance ? (
          <PillButton size="sm" variant={p.enabled ? "primary" : "outline"} onClick={() => togglePolicy(p)}>
            {p.enabled ? "Active" : "Disabled"}
          </PillButton>
        ) : (
          <StatusBadge status={p.enabled ? "active" : "disabled"} />
        ),
    },
  ];

  const auditCols: Column<GovernanceResponse["auditLogs"][number]>[] = [
    { key: "seq", header: "#", cell: (a) => <span className="mono text-xs">#{a.seq}</span> },
    { key: "actor", header: "Actor", cell: (a) => <span className="font-medium">{a.actor_name}</span> },
    { key: "action", header: "Action", cell: (a) => <span className="mono text-xs">{a.action}</span> },
    { key: "outcome", header: "Outcome", cell: (a) => <StatusBadge status={a.outcome} /> },
    {
      key: "hash",
      header: "Event Hash (SHA-256)",
      cell: (a) => <span className="mono text-xs text-muted-foreground">{a.event_hash.slice(0, 18)}…</span>,
    },
    { key: "at", header: "Recorded", cell: (a) => <span className="text-xs text-muted-foreground">{fmtTime(a.created_at)}</span> },
  ];

  const handleExport = async (format: "csv" | "json") => {
    try {
      await apiDownload(`/governance/audit/export?format=${format}`, `agentproof-audit-${workspaceId}.${format}`);
      toast.success(`Exported ${format.toUpperCase()} governance ledger`);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Governance Center"
        description="Configure deterministic execution policies, restrict sensitive tools, monitor risk alerts, and verify the SHA-256 audit hash chain."
        actions={
          <>
            <PillButton variant="outline" onClick={() => handleExport("csv")}>
              <Download className="size-4" /> Export CSV
            </PillButton>
            <PillButton variant="outline" onClick={() => handleExport("json")}>
              <FileJson className="size-4" /> Proof JSON
            </PillButton>
            <PillButton variant="outline" onClick={verifyChain}>
              <ShieldCheck className="size-4" /> Verify Audit Chain
            </PillButton>
            {canManageGovernance && (
              <>
                <PillButton variant="outline" onClick={anchorCheckpoint} disabled={anchoring}>
                  <Blocks className="size-4" /> {anchoring ? "Anchoring…" : "Anchor On-Chain"}
                </PillButton>
                <PillButton onClick={() => setCreateOpen(true)}>
                  <Plus className="size-4" /> New Policy
                </PillButton>
              </>
            )}
          </>
        }
      />

      {/* Chain Integrity + Post-Quantum Cryptography Attestation */}
      <div className="min-w-0 rounded-3xl border bg-card px-4 py-4 shadow-xs space-y-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex items-start gap-3 sm:items-center">
            <CheckCircle2
              className={`size-5 shrink-0 ${data.chainStatus.valid ? "text-[var(--risk-ok)]" : "text-[var(--risk-critical)]"}`}
            />
            <div className="min-w-0">
              <div className="text-sm font-medium text-foreground">
                {data.chainStatus.valid
                  ? `Quantum-Hardened Audit Chain Verified (${data.chainStatus.checkedCount} sequential records)`
                  : data.chainStatus.reason}
              </div>
              <div className="mono break-all text-xs text-muted-foreground">
                SHA-256 Head: {data.chainStatus.headHash.slice(0, 28)}…
                {data.chainStatus.pqc?.sha3HeadHash
                  ? ` · SHA3-512: ${data.chainStatus.pqc.sha3HeadHash.slice(0, 24)}…`
                  : ""}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data.chainStatus.pqc && (
              <span className="rounded-full border bg-secondary/60 px-3 py-1 text-[11px] font-semibold text-foreground">
                NIST PQC (FIPS 203/204)
              </span>
            )}
            <StatusBadge status={data.chainStatus.valid ? "verified" : "failed"} />
          </div>
        </div>

        {data.chainStatus.pqc && (
          <div className="grid gap-3 border-t pt-4 sm:grid-cols-3 text-xs">
            <div className="min-w-0 rounded-2xl border bg-secondary/35 p-3">
              <div className="flex flex-wrap items-center justify-between gap-1 font-medium text-foreground">
                <span>SHA3-512 Digest (FIPS 202)</span>
                <StatusBadge status="verified" />
              </div>
              <div className="mono mt-1.5 truncate text-[11px] text-muted-foreground">
                {data.chainStatus.pqc.sha3HeadHash}
              </div>
            </div>

            <div className="min-w-0 rounded-2xl border bg-secondary/35 p-3">
              <div className="flex flex-wrap items-center justify-between gap-1 font-medium text-foreground">
                <span>ML-DSA-65 Signature (FIPS 204)</span>
                <StatusBadge status={data.chainStatus.pqc.dsaVerified ? "verified" : "failed"} />
              </div>
              <div className="mono mt-1.5 break-all text-[11px] text-muted-foreground">
                Key: {data.chainStatus.pqc.dsaFingerprint} · {data.chainStatus.pqc.dsaSignatureBytes}B sig
              </div>
            </div>

            <div className="min-w-0 rounded-2xl border bg-secondary/35 p-3">
              <div className="flex flex-wrap items-center justify-between gap-1 font-medium text-foreground">
                <span>ML-KEM-768 + AES-256-GCM (FIPS 203)</span>
                <StatusBadge status={data.chainStatus.pqc.kemEnvelopeVerified ? "verified" : "failed"} />
              </div>
              <div className="mono mt-1.5 break-all text-[11px] text-muted-foreground">
                Key: {data.chainStatus.pqc.kemFingerprint} · {data.chainStatus.pqc.kemCiphertextBytes}B KEM ct
              </div>
            </div>
          </div>
        )}
      </div>

      {/* On-Chain EVM Anchoring (Solidity Registries + Keccak-256 / ECDSA) */}
      {data.blockchain && (
        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs space-y-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <SectionHeading
                title="EVM On-Chain Anchoring (Solidity Registries)"
                description="Classical Keccak-256 + ECDSA proof & agent commitments synced from Hardhat contracts alongside the PQC database ledger."
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="mono rounded-full border bg-secondary/60 px-3 py-1 font-medium text-foreground">
                Chain ID: {data.blockchain.chainId}
              </span>
              <StatusBadge
                status={data.blockchain.adapterKind === "evm" ? "active" : "simulated"}
              />
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            {[
              ["ProofRegistry.sol", data.blockchain.addresses.proofRegistry],
              ["AgentRegistry.sol", data.blockchain.addresses.agentRegistry],
              ["IdentityRegistry.sol", data.blockchain.addresses.identityRegistry],
              ["AssetRegistry.sol", data.blockchain.addresses.assetRegistry],
            ].map(([label, addr]) => (
              <div key={label} className="min-w-0 rounded-2xl border bg-secondary/35 p-3">
                <div className="font-medium text-foreground">{label}</div>
                <div className="mono mt-1 break-all text-[11px] text-muted-foreground">
                  {addr ? (
                    data.blockchain?.chainId === "11155111" ? (
                      <a
                        href={`https://sepolia.etherscan.io/address/${addr}`}
                        target="_blank"
                        rel="noreferrer"
                        className="underline decoration-dotted underline-offset-2 hover:text-foreground"
                      >
                        {addr}
                      </a>
                    ) : (
                      addr
                    )
                  ) : (
                    "Not configured in .env"
                  )}
                </div>
              </div>
            ))}
          </div>

          {data.blockchain.anchors.length > 0 && (
            <div className="space-y-2 border-t pt-3">
              <div className="text-xs font-medium text-muted-foreground">
                Recent Anchored Commitments ({data.blockchain.anchors.length})
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {data.blockchain.anchors.slice(0, 4).map((anc) => (
                  <div key={anc.id} className="min-w-0 rounded-2xl border bg-secondary/25 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="mono font-medium text-foreground">{anc.anchor_kind}</span>
                      <StatusBadge status={anc.simulated ? "pending" : "verified"} />
                    </div>
                    <div className="mono mt-1 break-all text-[11px] text-muted-foreground">
                      Tx:{" "}
                      {!anc.simulated && anc.chain_id === "11155111" ? (
                        <a
                          href={`https://sepolia.etherscan.io/tx/${anc.tx_hash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="underline decoration-dotted underline-offset-2 hover:text-foreground"
                        >
                          {anc.tx_hash}
                        </a>
                      ) : (
                        anc.tx_hash
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                      <span>Block #{anc.block_number} · Chain {anc.chain_id}</span>
                      <span>{fmtTime(anc.created_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Policies */}
      <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
        <SectionHeading title="Deterministic Governance Policies" description="Evaluated synchronously before every agent tool call" />
        <DataTable caption="Governance Policies" columns={policyCols} rows={data.policies} rowKey={(p) => p.id} />
      </div>

      {/* Alerts & RBAC Matrix */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
          <SectionHeading title="Policy Violation & Escalation Alerts" description="Real-time governance events requiring review" />
          <div className="space-y-3">
            {data.alerts.map((al) => (
              <div key={al.id} className="rounded-2xl border bg-secondary/35 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SeverityBadge severity={al.severity} />
                    <span className="font-medium text-sm">{al.title}</span>
                  </div>
                  <StatusBadge status={al.status} />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">{al.detail}</p>
                <div className="mt-2.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Agent: <strong className="text-foreground">{al.agent_name}</strong> · {fmtTime(al.created_at)}
                  </span>
                  {canManageGovernance && al.status !== "resolved" && (
                    <PillButton size="sm" variant="outline" onClick={() => resolveAlert(al.id)}>
                      Mark Resolved
                    </PillButton>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border bg-card p-6 shadow-xs">
          <SectionHeading title="RBAC Capability Matrix" description="Enforced server-side on every Control Tower endpoint" />
          <div className="space-y-3">
            {Object.entries(data.roleMatrix).map(([roleName, caps]) => (
              <div key={roleName} className="rounded-2xl border bg-secondary/30 p-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-foreground">{roleName}</div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {caps.map((c) => (
                    <span key={c} className="mono rounded-full border bg-card px-2 py-0.5 text-[10px] text-muted-foreground">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Audit Log */}
      <div className="rounded-3xl border bg-card p-6 shadow-xs">
        <SectionHeading title="Immutable Audit Trail" description="Append-only sequential hash chain across agents and operators" />
        <DataTable caption="Audit Logs" columns={auditCols} rows={data.auditLogs} rowKey={(a) => a.id} pageSize={8} />
      </div>

      {/* Guardrail Security Scans */}
      {data.guardrailScans && (
        <div className="rounded-3xl border bg-card p-6 shadow-xs">
          <SectionHeading
            title="Pre-Execution Guardrail Scans"
            description="Automated prompt injection, credential exposure, and PII scan log across workflows and sandbox tests"
          />
          <DataTable
            caption="Guardrail Scans"
            columns={[
              { key: "source", header: "Source", cell: (g) => <span className="mono text-xs">{g.source}</span> },
              {
                key: "verdict",
                header: "Verdict",
                cell: (g) => <StatusBadge status={g.verdict === "clean" ? "allow" : "blocked"} />,
              },
              { key: "risk", header: "Risk", cell: (g) => <SeverityBadge severity={g.risk_level} /> },
              {
                key: "preview",
                header: "Input Preview",
                cell: (g) => <span className="text-xs text-muted-foreground truncate max-w-md block">{g.input_preview}</span>,
              },
              { key: "at", header: "Scanned At", cell: (g) => <span className="text-xs text-muted-foreground">{fmtTime(g.created_at)}</span> },
            ]}
            rows={data.guardrailScans}
            rowKey={(g) => g.id}
            pageSize={6}
            emptyTitle="No guardrail scans logged yet"
            emptyDescription="Execute a workflow or Agent Sandbox test to record live guardrail evaluations."
          />
        </div>
      )}

      {/* Create Policy Modal */}
      {canManageGovernance && (
        <Modal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          title="Create Governance Policy"
          description="Enforce tool restrictions, HITL gates, or budget thresholds across agents."
        >
          <form onSubmit={handleCreatePolicy} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Policy Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Restrict External Payouts"
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Rule Type</label>
                <select
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as any)}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
                >
                  <option value="hitl_gate">HITL Gate (Require Human Approval)</option>
                  <option value="tool_restriction">Tool Restriction (Hard Block)</option>
                  <option value="budget_cap">Budget Cap (Token / Cost Threshold)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Description</label>
              <input
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain why and when this rule triggers…"
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Target Tools (comma-sep)</label>
                <input
                  value={toolsText}
                  onChange={(e) => setToolsText(e.target.value)}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Max Tokens</label>
                <input
                  type="number"
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(e.target.value)}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Risk Severity</label>
                <select
                  value={riskLevel}
                  onChange={(e) => setRiskLevel(e.target.value as Severity)}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <PillButton variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </PillButton>
              <PillButton type="submit">Activate Policy</PillButton>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
