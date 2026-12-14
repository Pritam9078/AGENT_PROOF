import { getDb } from "../database/client.js";
import { nowIso } from "../core/time.js";
import { notFound, conflict } from "../core/errors.js";
import { newId } from "../core/ids.js";
import { appendAuditEvent } from "./governanceService.js";
import { recordLog } from "../observability/telemetryService.js";
import { resumeWorkflowAfterApproval } from "../orchestration/workflowEngine.js";

export async function listApprovals(workspaceId: string, statusFilter?: string) {
  const db = getDb();
  const rows =
    statusFilter && statusFilter !== "all"
      ? await db.all(`SELECT * FROM approvals WHERE workspace_id = ? AND status = ? ORDER BY requested_at DESC`, [
          workspaceId,
          statusFilter,
        ])
      : await db.all(`SELECT * FROM approvals WHERE workspace_id = ? ORDER BY requested_at DESC`, [workspaceId]);
  return rows.map((r) => ({
    ...r,
    context: JSON.parse(r.context_json || "{}"),
  }));
}

export async function decideApproval(params: {
  workspaceId: string;
  approvalId: string;
  decision: "approved" | "rejected";
  reviewerName: string;
  reviewerNotes: string;
}) {
  const db = getDb();
  const row = await db.get(`SELECT * FROM approvals WHERE id = ? AND workspace_id = ?`, [
    params.approvalId,
    params.workspaceId,
  ]);
  if (!row) throw notFound("Approval request");
  if (row.status !== "pending") {
    throw conflict(`Approval ${params.approvalId} was already ${row.status}.`);
  }

  const reviewedAt = nowIso();
  await db.run(
    `UPDATE approvals SET status = ?, reviewer_name = ?, reviewer_notes = ?, reviewed_at = ? WHERE id = ?`,
    [params.decision, params.reviewerName, params.reviewerNotes, reviewedAt, params.approvalId],
  );

  const run = await db.get(`SELECT * FROM workflow_runs WHERE id = ?`, [row.run_id]);

  await appendAuditEvent({
    workspaceId: params.workspaceId,
    actorType: "user",
    actorName: params.reviewerName,
    action: `approval.${params.decision}`,
    resourceType: "approval",
    resourceId: params.approvalId,
    outcome: params.decision === "approved" ? "allow" : "deny",
    detail: { agentName: row.agent_name, tool: row.tool_name, notes: params.reviewerNotes },
  });

  if (run) {
    await db.run(
      `INSERT INTO agent_messages (id, run_id, workspace_id, from_agent, to_agent, message_type, summary, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, 'result', ?, ?, ?)`,
      [
        newId("msg"),
        run.id,
        params.workspaceId,
        `Human (${params.reviewerName})`,
        row.agent_name,
        `Approval ${params.decision.toUpperCase()}: ${params.reviewerNotes || "Decision recorded."}`,
        JSON.stringify({ approvalId: params.approvalId, decision: params.decision }),
        reviewedAt,
      ],
    );

    await recordLog({
      workspaceId: params.workspaceId,
      traceId: run.trace_id,
      runId: run.id,
      agentName: row.agent_name,
      level: params.decision === "approved" ? "info" : "warn",
      eventType: `hitl.${params.decision}`,
      message: `${params.reviewerName} ${params.decision} action "${row.action_summary}" (${row.tool_name}).`,
    });
  }

  if (params.decision === "approved" && run) {
    await resumeWorkflowAfterApproval(params.workspaceId, row.run_id, row.step_id);
  } else if (params.decision === "rejected" && run) {
    await db.run(`UPDATE workflow_steps SET status = 'blocked', error_message = ?, completed_at = ? WHERE id = ?`, [
      `Rejected by ${params.reviewerName}: ${params.reviewerNotes || "Policy review rejected"}`,
      reviewedAt,
      row.step_id,
    ]);
    await db.run(`UPDATE workflow_runs SET status = 'cancelled', error_message = ?, completed_at = ? WHERE id = ?`, [
      `Cancelled after human rejection (${params.approvalId})`,
      reviewedAt,
      row.run_id,
    ]);
  }

  return db.get(`SELECT * FROM approvals WHERE id = ?`, [params.approvalId]);
}
