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
  const runs = await db.all(
    `SELECT * FROM workflow_runs WHERE workspace_id = ? ORDER BY started_at DESC LIMIT ?`,
    [workspaceId, limit],
  );

  return Promise.all(
    runs.map(async (r) => ({
      ...r,
      steps: (
        await db.all(`SELECT * FROM workflow_steps WHERE run_id = ? ORDER BY execution_group ASC, step_order ASC`, [r.id])
      ).map((s) => ({
        ...s,
        input: JSON.parse(s.input_payload || "{}"),
        output: JSON.parse(s.output_payload || "{}"),
      })),
      messages: (
        await db.all(`SELECT * FROM agent_messages WHERE run_id = ? ORDER BY created_at ASC`, [r.id])
      ).map((m) => ({ ...m, payload: JSON.parse(m.payload_json || "{}") })),
    })),
  );
}

export async function getWorkflowRun(workspaceId: string, runId: string) {
  const run = (await listWorkflowRuns(workspaceId, 100)).find((r) => r.id === runId);
  if (!run) throw notFound("Workflow run");
  return run;
}
