import { getDb } from "../database/client.js";
import { computeAuditHash } from "../core/hash.js";
import { generateWorkspacePqcAttestation } from "../core/pqc.js";
import { getBlockchainAdapter, toCommitment } from "../integrations/blockchain/index.js";
import { newId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { notFound } from "../core/errors.js";
import type { PolicyRule, RiskLevel } from "../governance/policyEngine.js";

const GENESIS_HASH = "0".repeat(64);
const auditWriteQueues = new Map<string, Promise<unknown>>();

function runSerializedAudit<T>(workspaceId: string, fn: () => Promise<T>): Promise<T> {
  const prev = auditWriteQueues.get(workspaceId) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  auditWriteQueues.set(workspaceId, next);
  return next;
}

export async function appendAuditEvent(params: {
  workspaceId: string;
  actorType: "user" | "agent" | "system";
  actorName: string;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: "allow" | "deny" | "info";
  detail?: Record<string, unknown>;
  createdAt?: string;
}) {
  return runSerializedAudit(params.workspaceId, async () => {
    const db = getDb();
    const last = await db.get(
      `SELECT seq, event_hash FROM audit_logs WHERE workspace_id = ? ORDER BY seq DESC LIMIT 1`,
      [params.workspaceId],
    );

    const seq = last ? Number(last.seq) + 1 : 1;
    const prevHash = last ? String(last.event_hash) : GENESIS_HASH;
    const createdAt = params.createdAt ?? nowIso();
    const detail = params.detail ?? {};
    const id = newId("aud");

    const eventHash = computeAuditHash(prevHash, {
      id,
      workspaceId: params.workspaceId,
      seq,
      actorType: params.actorType,
      actorName: params.actorName,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      outcome: params.outcome,
      detail,
      createdAt,
    });

    await db.run(
      `INSERT INTO audit_logs (id, workspace_id, seq, actor_type, actor_name, action, resource_type, resource_id, outcome, detail_json, prev_hash, event_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.workspaceId,
        seq,
        params.actorType,
        params.actorName,
        params.action,
        params.resourceType,
        params.resourceId,
        params.outcome,
        JSON.stringify(detail),
        prevHash,
        eventHash,
        createdAt,
      ],
    );

    return { id, seq, prevHash, eventHash, createdAt };
  });
}

const pqcSummaryCache = new Map<string, ReturnType<typeof generateWorkspacePqcAttestation> extends Promise<infer T> ? T : never>();

async function getCachedPqcAttestation(params: {
  workspaceId: string;
  sha256HeadHash: string;
  checkedCount: number;
  chainValid: boolean;
}) {
  const key = `${params.workspaceId}:${params.checkedCount}:${params.sha256HeadHash}:${params.chainValid}`;
  const hit = pqcSummaryCache.get(key);
  if (hit) return hit;
  const fresh = await generateWorkspacePqcAttestation(params);
  if (pqcSummaryCache.size > 100) pqcSummaryCache.clear();
  pqcSummaryCache.set(key, fresh);
  return fresh;
}

export async function verifyAuditChain(workspaceId: string, opts: { includeFullPqc?: boolean } = {}) {
  const db = getDb();
  const rows = await db.all(`SELECT * FROM audit_logs WHERE workspace_id = ? ORDER BY seq ASC`, [workspaceId]);

  let expectedPrev = GENESIS_HASH;
  for (const row of rows) {
    if (row.prev_hash !== expectedPrev) {
      const pqcFail = await generateWorkspacePqcAttestation({
        workspaceId,
        sha256HeadHash: rows[rows.length - 1]?.event_hash ?? GENESIS_HASH,
        checkedCount: rows.length,
        chainValid: false,
      });
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtSeq: row.seq,
        reason: `Previous hash mismatch at sequence #${row.seq}`,
        headHash: rows[rows.length - 1]?.event_hash ?? GENESIS_HASH,
        pqc: {
          standard: pqcFail.standard,
          algorithms: pqcFail.algorithms,
          sha3HeadHash: pqcFail.sha3HeadHash,
          dsaFingerprint: pqcFail.dsaFingerprint,
          kemFingerprint: pqcFail.kemFingerprint,
          dsaSignaturePreview: pqcFail.dsaSignaturePreview,
          dsaSignatureBytes: pqcFail.dsaSignatureBytes,
          dsaVerified: pqcFail.dsaVerified,
          kemCiphertextPreview: pqcFail.kemCiphertextPreview,
          kemCiphertextBytes: pqcFail.kemCiphertextBytes,
          kemEnvelopeVerified: pqcFail.kemEnvelopeVerified,
        },
      };
    }
    const recomputed = computeAuditHash(row.prev_hash, {
      id: row.id,
      workspaceId: row.workspace_id,
      seq: row.seq,
      actorType: row.actor_type,
      actorName: row.actor_name,
      action: row.action,
      resourceType: row.resource_type,
      resourceId: row.resource_id,
      outcome: row.outcome,
      detail: JSON.parse(row.detail_json || "{}"),
      createdAt: row.created_at,
    });
    if (recomputed !== row.event_hash) {
      const pqcFail = await generateWorkspacePqcAttestation({
        workspaceId,
        sha256HeadHash: rows[rows.length - 1]?.event_hash ?? GENESIS_HASH,
        checkedCount: rows.length,
        chainValid: false,
      });
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtSeq: row.seq,
        reason: `Event payload hash mismatch at sequence #${row.seq}`,
        headHash: rows[rows.length - 1]?.event_hash ?? GENESIS_HASH,
        pqc: {
          standard: pqcFail.standard,
          algorithms: pqcFail.algorithms,
          sha3HeadHash: pqcFail.sha3HeadHash,
          dsaFingerprint: pqcFail.dsaFingerprint,
          kemFingerprint: pqcFail.kemFingerprint,
          dsaSignaturePreview: pqcFail.dsaSignaturePreview,
          dsaSignatureBytes: pqcFail.dsaSignatureBytes,
          dsaVerified: pqcFail.dsaVerified,
          kemCiphertextPreview: pqcFail.kemCiphertextPreview,
          kemCiphertextBytes: pqcFail.kemCiphertextBytes,
          kemEnvelopeVerified: pqcFail.kemEnvelopeVerified,
        },
      };
    }
    expectedPrev = row.event_hash;
  }

  const pqc = await getCachedPqcAttestation({
    workspaceId,
    sha256HeadHash: expectedPrev,
    checkedCount: rows.length,
    chainValid: true,
  });

  return {
    valid: true,
    checkedCount: rows.length,
    brokenAtSeq: null,
    reason: "All audit records verified sequentially via SHA-256 + SHA3-512 & NIST FIPS 203/204 PQC.",
    headHash: expectedPrev,
    pqc: opts.includeFullPqc
      ? pqc
      : {
          standard: pqc.standard,
          algorithms: pqc.algorithms,
          sha3HeadHash: pqc.sha3HeadHash,
          dsaFingerprint: pqc.dsaFingerprint,
          kemFingerprint: pqc.kemFingerprint,
          dsaSignaturePreview: pqc.dsaSignaturePreview,
          dsaSignatureBytes: pqc.dsaSignatureBytes,
          dsaVerified: pqc.dsaVerified,
          kemCiphertextPreview: pqc.kemCiphertextPreview,
          kemCiphertextBytes: pqc.kemCiphertextBytes,
          kemEnvelopeVerified: pqc.kemEnvelopeVerified,
        },
  };
}

export async function listAuditLogs(workspaceId: string, limit = 80) {
  const db = getDb();
  const rows = await db.all(`SELECT * FROM audit_logs WHERE workspace_id = ? ORDER BY seq DESC LIMIT ?`, [
    workspaceId,
    limit,
  ]);
  return rows.map((r) => ({ ...r, detail: JSON.parse(r.detail_json || "{}") }));
}

export async function listPolicies(
  workspaceId: string,
): Promise<Array<PolicyRule & { description: string; version: number; updatedAt: string }>> {
  const db = getDb();
  const rows = await db.all(`SELECT * FROM governance_policies WHERE workspace_id = ? ORDER BY updated_at DESC`, [
    workspaceId,
  ]);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    ruleType: r.rule_type,
    targetScope: r.target_scope,
    restrictedTools: JSON.parse(r.restricted_tools_json || "[]"),
    hitlTools: JSON.parse(r.hitl_tools_json || "[]"),
    maxTokensLimit: r.max_tokens_limit,
    maxCostUsd: r.max_cost_usd,
    riskLevel: r.risk_level,
    enabled: Boolean(r.enabled),
    version: r.version,
    updatedAt: r.updated_at,
  }));
}

export async function createPolicy(
  workspaceId: string,
  actorName: string,
  input: {
    name: string;
    description: string;
    ruleType: "tool_restriction" | "hitl_gate" | "budget_cap" | "rate_guard";
    targetScope: string;
    restrictedTools: string[];
    hitlTools: string[];
    maxTokensLimit: number;
    maxCostUsd: number;
    riskLevel: RiskLevel;
  },
) {
  const db = getDb();
  const id = newId("pol");
  const ts = nowIso();
  await db.run(
    `INSERT INTO governance_policies (id, workspace_id, name, description, rule_type, target_scope, restricted_tools_json, hitl_tools_json, max_tokens_limit, max_cost_usd, risk_level, enabled, version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    [
      id,
      workspaceId,
      input.name,
      input.description,
      input.ruleType,
      input.targetScope,
      JSON.stringify(input.restrictedTools),
      JSON.stringify(input.hitlTools),
      input.maxTokensLimit,
      input.maxCostUsd,
      input.riskLevel,
      ts,
      ts,
    ],
  );

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "policy.created",
    resourceType: "policy",
    resourceId: id,
    outcome: "allow",
    detail: { name: input.name, ruleType: input.ruleType, riskLevel: input.riskLevel },
  });

  return (await listPolicies(workspaceId)).find((p) => p.id === id)!;
}

export async function togglePolicy(workspaceId: string, policyId: string, enabled: boolean, actorName: string) {
  const db = getDb();
  const existing = await db.get(`SELECT * FROM governance_policies WHERE id = ? AND workspace_id = ?`, [
    policyId,
    workspaceId,
  ]);
  if (!existing) throw notFound("Governance policy");
  await db.run(`UPDATE governance_policies SET enabled = ?, version = version + 1, updated_at = ? WHERE id = ?`, [
    enabled ? 1 : 0,
    nowIso(),
    policyId,
  ]);
  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: enabled ? "policy.enabled" : "policy.disabled",
    resourceType: "policy",
    resourceId: policyId,
    outcome: "allow",
    detail: { name: existing.name },
  });
  return (await listPolicies(workspaceId)).find((p) => p.id === policyId)!;
}

export async function recordPolicyAlert(params: {
  workspaceId: string;
  policyId?: string | null;
  policyName: string;
  agentId?: string | null;
  agentName: string;
  severity: RiskLevel;
  title: string;
  detail: string;
  createdAt?: string;
}) {
  const db = getDb();
  const id = newId("alt");
  await db.run(
    `INSERT INTO policy_alerts (id, workspace_id, policy_id, policy_name, agent_id, agent_name, severity, title, detail, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
    [
      id,
      params.workspaceId,
      params.policyId ?? null,
      params.policyName,
      params.agentId ?? null,
      params.agentName,
      params.severity,
      params.title,
      params.detail,
      params.createdAt ?? nowIso(),
    ],
  );
  return id;
}

export async function listPolicyAlerts(workspaceId: string) {
  const db = getDb();
  return db.all(`SELECT * FROM policy_alerts WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 50`, [workspaceId]);
}

export async function resolvePolicyAlert(workspaceId: string, alertId: string, actorName: string) {
  const db = getDb();
  const existing = await db.get(`SELECT * FROM policy_alerts WHERE id = ? AND workspace_id = ?`, [alertId, workspaceId]);
  if (!existing) throw notFound("Policy alert");
  await db.run(`UPDATE policy_alerts SET status = 'resolved' WHERE id = ?`, [alertId]);
  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "alert.resolved",
    resourceType: "policy_alert",
    resourceId: alertId,
    outcome: "allow",
    detail: { title: existing.title },
  });
  return db.get(`SELECT * FROM policy_alerts WHERE id = ?`, [alertId]);
}

export async function listGuardrailScans(workspaceId: string, limit = 30) {
  const db = getDb();
  const rows = await db.all(
    `SELECT * FROM guardrail_scans WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?`,
    [workspaceId, limit],
  );
  return rows.map((r) => ({
    ...r,
    findings: JSON.parse(r.findings_json || "[]"),
  }));
}

export async function getBlockchainOverview(workspaceId: string) {
  const db = getDb();
  const adapter = getBlockchainAdapter();
  const anchors = await db.all(
    `SELECT * FROM blockchain_anchors WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 20`,
    [workspaceId],
  );
  return {
    adapterKind: adapter.kind,
    chainId: adapter.chainId,
    addresses: adapter.addresses,
    anchors: anchors.map((a) => ({
      ...a,
      simulated: Boolean(a.simulated),
    })),
  };
}

export async function anchorAuditCheckpointOnChain(workspaceId: string, actorName: string) {
  const db = getDb();
  const chainStatus = await verifyAuditChain(workspaceId);
  if (!chainStatus.valid) {
    throw new Error("Cannot anchor broken audit chain on-chain");
  }

  const adapter = getBlockchainAdapter();
  const ts = nowIso();
  const commitment = toCommitment(
    `ap-proof:${workspaceId}:${chainStatus.checkedCount}:${chainStatus.headHash}:${ts}`,
  );
  const subjectCommitment = toCommitment(`workspace:${workspaceId}`);
  const pqcDigestCommitment = toCommitment(`sha3-512:${chainStatus.pqc.sha3HeadHash}`);

  const receipt = await adapter.anchorProof({
    commitment,
    subjectCommitment,
    pqcDigestCommitment,
  });

  const id = newId("anc");
  await db.run(
    `INSERT INTO blockchain_anchors
     (id, workspace_id, anchor_kind, commitment, subject_commitment, pqc_digest_commitment, sha256_head, sha3_head, record_count, tx_hash, block_number, chain_id, contract_address, simulated, anchored_by, created_at)
     VALUES (?, ?, 'audit_checkpoint', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      workspaceId,
      commitment,
      subjectCommitment,
      pqcDigestCommitment,
      chainStatus.headHash,
      chainStatus.pqc.sha3HeadHash,
      chainStatus.checkedCount,
      receipt.txHash,
      receipt.blockNumber,
      receipt.chainId,
      adapter.addresses.proofRegistry,
      receipt.simulated ? 1 : 0,
      actorName,
      ts,
    ],
  );

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "blockchain.proof_anchored",
    resourceType: "blockchain_anchor",
    resourceId: id,
    outcome: "allow",
    detail: {
      adapterKind: adapter.kind,
      chainId: receipt.chainId,
      blockNumber: receipt.blockNumber,
      txHash: receipt.txHash,
      simulated: receipt.simulated,
      commitment,
    },
  });

  const saved = await db.get(`SELECT * FROM blockchain_anchors WHERE id = ?`, [id]);
  return {
    ...saved,
    simulated: Boolean(saved?.simulated),
  };
}
