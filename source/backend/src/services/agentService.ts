import { getDb } from "../database/client.js";
import { newId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { notFound, badRequest } from "../core/errors.js";
import { appendAuditEvent } from "./governanceService.js";
import { getBlockchainAdapter, toCommitment } from "../integrations/blockchain/index.js";

export function mapAgentRow(row: any) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    roleTitle: row.role_title,
    description: row.description,
    status: row.status,
    health: row.health,
    version: row.version,
    modelProvider: row.model_provider,
    modelName: row.model_name,
    capabilities: JSON.parse(row.capabilities_json || "[]") as string[],
    tools: JSON.parse(row.tools_json || "[]") as string[],
    maxTokensPerRun: row.max_tokens_per_run,
    costLimitUsd: row.cost_limit_usd,
    avgLatencyMs: row.avg_latency_ms,
    successRate: row.success_rate,
    totalRuns: row.total_runs,
    lastHeartbeat: row.last_heartbeat,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listAgents(workspaceId: string) {
  const db = getDb();
  const rows = await db.all(`SELECT * FROM agents WHERE workspace_id = ? ORDER BY created_at DESC`, [workspaceId]);
  return rows.map(mapAgentRow);
}

export async function getAgentDetails(workspaceId: string, agentId: string) {
  const db = getDb();
  const row = await db.get(`SELECT * FROM agents WHERE id = ? AND workspace_id = ?`, [agentId, workspaceId]);
  if (!row) throw notFound("Agent");

  const versions = await db.all(`SELECT * FROM agent_versions WHERE agent_id = ? ORDER BY created_at DESC`, [agentId]);
  const recentSteps = await db.all(
    `SELECT ws.*, wr.workflow_name, wr.trace_id
     FROM workflow_steps ws
     JOIN workflow_runs wr ON wr.id = ws.run_id
     WHERE ws.agent_id = ? AND ws.workspace_id = ?
     ORDER BY ws.started_at DESC LIMIT 12`,
    [agentId, workspaceId],
  );

  return {
    ...mapAgentRow(row),
    versions,
    recentSteps,
  };
}

export async function registerAgent(
  workspaceId: string,
  actorName: string,
  input: {
    name: string;
    roleTitle: string;
    description: string;
    modelProvider: string;
    modelName: string;
    capabilities: string[];
    tools: string[];
    maxTokensPerRun: number;
    costLimitUsd: number;
    version?: string;
  },
) {
  const db = getDb();
  const id = newId("agt");
  const ts = nowIso();
  const version = input.version ?? "v1.0.0";

  await db.run(
    `INSERT INTO agents (id, workspace_id, name, role_title, description, status, health, version, model_provider, model_name, capabilities_json, tools_json, max_tokens_per_run, cost_limit_usd, avg_latency_ms, success_rate, total_runs, last_heartbeat, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'active', 'healthy', ?, ?, ?, ?, ?, ?, ?, 0, 100.0, 0, ?, ?, ?)`,
    [
      id,
      workspaceId,
      input.name,
      input.roleTitle,
      input.description,
      version,
      input.modelProvider,
      input.modelName,
      JSON.stringify(input.capabilities),
      JSON.stringify(input.tools),
      input.maxTokensPerRun,
      input.costLimitUsd,
      ts,
      ts,
      ts,
    ],
  );

  await db.run(
    `INSERT INTO agent_versions (id, agent_id, version, model_provider, model_name, changelog, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [newId("ver"), id, version, input.modelProvider, input.modelName, "Initial agent registration", actorName, ts],
  );

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "agent.registered",
    resourceType: "agent",
    resourceId: id,
    outcome: "allow",
    detail: { name: input.name, model: input.modelName, tools: input.tools },
  });

  try {
    const adapter = getBlockchainAdapter();
    const agentCommitment = toCommitment(`agent:${id}`);
    const ownerCommitment = toCommitment(`workspace:${workspaceId}`);
    const capCommitment = toCommitment(JSON.stringify([...input.tools].sort()));
    const receipt = await adapter.registerAgent({
      agentCommitment,
      ownerCommitment,
      capabilityCommitment: capCommitment,
    });
    await db.run(
      `INSERT INTO blockchain_anchors
       (id, workspace_id, anchor_kind, commitment, subject_commitment, pqc_digest_commitment, sha256_head, sha3_head, record_count, tx_hash, block_number, chain_id, contract_address, simulated, anchored_by, created_at)
       VALUES (?, ?, 'agent_registered', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId("anc"),
        workspaceId,
        agentCommitment,
        ownerCommitment,
        capCommitment,
        agentCommitment,
        capCommitment,
        receipt.txHash,
        receipt.blockNumber,
        receipt.chainId,
        adapter.addresses.agentRegistry,
        receipt.simulated ? 1 : 0,
        actorName,
        ts,
      ],
    );
  } catch {
    // Non-blocking if external RPC node is temporarily unreachable
  }

  return getAgentDetails(workspaceId, id);
}

export async function controlAgentLifecycle(
  workspaceId: string,
  agentId: string,
  action: "start" | "pause" | "stop" | "restart",
  actorName: string,
) {
  const db = getDb();
  const row = await db.get(`SELECT * FROM agents WHERE id = ? AND workspace_id = ?`, [agentId, workspaceId]);
  if (!row) throw notFound("Agent");

  const statusMap: Record<typeof action, { status: string; health: string }> = {
    start: { status: "active", health: "healthy" },
    pause: { status: "paused", health: "healthy" },
    stop: { status: "stopped", health: "offline" },
    restart: { status: "active", health: "healthy" },
  };
  const next = statusMap[action];
  const ts = nowIso();
  await db.run(`UPDATE agents SET status = ?, health = ?, last_heartbeat = ?, updated_at = ? WHERE id = ?`, [
    next.status,
    next.health,
    ts,
    ts,
    agentId,
  ]);

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: `agent.${action}`,
    resourceType: "agent",
    resourceId: agentId,
    outcome: "allow",
    detail: { agentName: row.name, newStatus: next.status },
  });

  return getAgentDetails(workspaceId, agentId);
}

export async function bumpAgentVersion(
  workspaceId: string,
  agentId: string,
  actorName: string,
  input: { version: string; modelProvider: string; modelName: string; changelog: string; tools?: string[] },
) {
  const db = getDb();
  const row = await db.get(`SELECT * FROM agents WHERE id = ? AND workspace_id = ?`, [agentId, workspaceId]);
  if (!row) throw notFound("Agent");
  if (!input.version.trim()) throw badRequest("Version string is required.");

  const ts = nowIso();
  await db.run(
    `UPDATE agents SET version = ?, model_provider = ?, model_name = ?, tools_json = COALESCE(?, tools_json), updated_at = ? WHERE id = ?`,
    [
      input.version,
      input.modelProvider,
      input.modelName,
      input.tools ? JSON.stringify(input.tools) : null,
      ts,
      agentId,
    ],
  );

  await db.run(
    `INSERT INTO agent_versions (id, agent_id, version, model_provider, model_name, changelog, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [newId("ver"), agentId, input.version, input.modelProvider, input.modelName, input.changelog, actorName, ts],
  );

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "agent.version_deployed",
    resourceType: "agent",
    resourceId: agentId,
    outcome: "allow",
    detail: { agentName: row.name, version: input.version, modelName: input.modelName },
  });

  return getAgentDetails(workspaceId, agentId);
}
