import { getDb } from "../database/client.js";
import { newId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { notFound } from "../core/errors.js";
import { appendAuditEvent } from "./governanceService.js";
import type { WorkflowNodeDef } from "../orchestration/workflowEngine.js";

export async function listWorkflows(workspaceId: string) {
  const db = getDb();
  const rows = await db.all(`SELECT * FROM workflows WHERE workspace_id = ? ORDER BY updated_at DESC`, [workspaceId]);
  return rows.map((w) => ({
    ...w,
    nodes: JSON.parse(w.nodes_json || "[]") as WorkflowNodeDef[],
  }));
}

export async function createWorkflow(
  workspaceId: string,
  actorName: string,
  input: {
    name: string;
    description: string;
    executionMode: "sequential" | "parallel" | "hybrid";
    nodes: WorkflowNodeDef[];
  },
) {
  const db = getDb();
  const id = newId("wf");
  const ts = nowIso();
  await db.run(
    `INSERT INTO workflows (id, workspace_id, name, description, execution_mode, nodes_json, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    [id, workspaceId, input.name, input.description, input.executionMode, JSON.stringify(input.nodes), actorName, ts, ts],
  );

  await appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "workflow.created",
    resourceType: "workflow",
    resourceId: id,
    outcome: "allow",
    detail: { name: input.name, mode: input.executionMode, steps: input.nodes.length },
  });

  return (await listWorkflows(workspaceId)).find((w) => w.id === id)!;
}

export async function listWorkflowRuns(workspaceId: string, limit = 30) {
  const db = getDb();
  const [runs, allSteps, allMessages] = await Promise.all([
    db.all(
      `SELECT * FROM workflow_runs WHERE workspace_id = ? ORDER BY started_at DESC LIMIT ?`,
      [workspaceId, limit],
    ),
    db.all(
      `SELECT ws.* FROM workflow_steps ws
       JOIN workflow_runs wr ON wr.id = ws.run_id
       WHERE wr.workspace_id = ?
       ORDER BY ws.execution_group ASC, ws.step_order ASC`,
      [workspaceId],
    ),
    db.all(
      `SELECT am.* FROM agent_messages am
       JOIN workflow_runs wr ON wr.id = am.run_id
       WHERE wr.workspace_id = ?
       ORDER BY am.created_at ASC`,
      [workspaceId],
    ),
  ]);

  const stepsByRun = new Map<string, any[]>();
  for (const s of allSteps) {
    const parsed = {
      ...s,
      input: JSON.parse(s.input_payload || "{}"),
      output: JSON.parse(s.output_payload || "{}"),
    };
    const list = stepsByRun.get(s.run_id);
    if (list) list.push(parsed);
    else stepsByRun.set(s.run_id, [parsed]);
  }

  const msgsByRun = new Map<string, any[]>();
  for (const m of allMessages) {
    const parsed = { ...m, payload: JSON.parse(m.payload_json || "{}") };
    const list = msgsByRun.get(m.run_id);
    if (list) list.push(parsed);
    else msgsByRun.set(m.run_id, [parsed]);
  }

  return runs.map((r) => ({
    ...r,
    steps: stepsByRun.get(r.id) ?? [],
    messages: msgsByRun.get(r.id) ?? [],
  }));
}

export async function getWorkflowRun(workspaceId: string, runId: string) {
  const db = getDb();
  const run = await db.get(`SELECT * FROM workflow_runs WHERE id = ? AND workspace_id = ?`, [runId, workspaceId]);
  if (!run) throw notFound("Workflow run");

  const [steps, messages] = await Promise.all([
    db.all(`SELECT * FROM workflow_steps WHERE run_id = ? ORDER BY execution_group ASC, step_order ASC`, [runId]),
    db.all(`SELECT * FROM agent_messages WHERE run_id = ? ORDER BY created_at ASC`, [runId]),
  ]);

  return {
    ...run,
    steps: steps.map((s) => ({
      ...s,
      input: JSON.parse(s.input_payload || "{}"),
      output: JSON.parse(s.output_payload || "{}"),
    })),
    messages: messages.map((m) => ({ ...m, payload: JSON.parse(m.payload_json || "{}") })),
  };
}
