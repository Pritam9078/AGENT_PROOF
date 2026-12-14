import { getDb } from "../database/client.js";
import { newId } from "../core/ids.js";
import { nowIso } from "../core/time.js";
import { notFound } from "../core/errors.js";
import { appendAuditEvent } from "./governanceService.js";
import type { WorkflowNodeDef } from "../orchestration/workflowEngine.js";

export function listWorkflows(workspaceId: string) {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM workflows WHERE workspace_id = ? ORDER BY updated_at DESC`).all(workspaceId);
  return rows.map((w) => ({
    ...w,
    nodes: JSON.parse(w.nodes_json || "[]") as WorkflowNodeDef[],
  }));
}

export function createWorkflow(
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
  db.prepare(
    `INSERT INTO workflows (id, workspace_id, name, description, execution_mode, nodes_json, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
  ).run(id, workspaceId, input.name, input.description, input.executionMode, JSON.stringify(input.nodes), actorName, ts, ts);

  appendAuditEvent({
    workspaceId,
    actorType: "user",
    actorName,
    action: "workflow.created",
    resourceType: "workflow",
    resourceId: id,
    outcome: "allow",
    detail: { name: input.name, mode: input.executionMode, steps: input.nodes.length },
  });

  return listWorkflows(workspaceId).find((w) => w.id === id)!;
}

export function listWorkflowRuns(workspaceId: string, limit = 30) {
  const db = getDb();
  const runs = db
    .prepare(`SELECT * FROM workflow_runs WHERE workspace_id = ? ORDER BY started_at DESC LIMIT ?`)
    .all(workspaceId, limit);

  return runs.map((r) => ({
    ...r,
    steps: db
      .prepare(`SELECT * FROM workflow_steps WHERE run_id = ? ORDER BY execution_group ASC, step_order ASC`)
      .all(r.id)
      .map((s) => ({
        ...s,
        input: JSON.parse(s.input_payload || "{}"),
        output: JSON.parse(s.output_payload || "{}"),
      })),
    messages: db
      .prepare(`SELECT * FROM agent_messages WHERE run_id = ? ORDER BY created_at ASC`)
      .all(r.id)
      .map((m) => ({ ...m, payload: JSON.parse(m.payload_json || "{}") })),
  }));
}

export function getWorkflowRun(workspaceId: string, runId: string) {
  const run = listWorkflowRuns(workspaceId, 100).find((r) => r.id === runId);
  if (!run) throw notFound("Workflow run");
  return run;
}
