import { getDb } from "../database/client.js";
import { nowIso } from "../core/time.js";

export type WebhookEventType = "workflow.failed" | "governance.blocked" | "approval.requested" | "webhook.test";

export async function getWebhookConfig(workspaceId: string) {
  const db = getDb();
  const row = await db.get(`SELECT * FROM workspace_webhooks WHERE workspace_id = ?`, [workspaceId]);
  if (!row) {
    return {
      workspaceId,
      webhookUrl: "",
      enabled: false,
      onFailure: true,
      onPolicyBlock: true,
      onHitl: true,
      lastStatus: null as string | null,
      lastSentAt: null as string | null,
    };
  }
  return {
    workspaceId: row.workspace_id,
    webhookUrl: row.webhook_url || "",
    enabled: Boolean(row.enabled),
    onFailure: Boolean(row.on_failure),
    onPolicyBlock: Boolean(row.on_policy_block),
    onHitl: Boolean(row.on_hitl),
    lastStatus: row.last_status ?? null,
    lastSentAt: row.last_sent_at ?? null,
  };
}

export async function upsertWebhookConfig(
  workspaceId: string,
  input: {
    webhookUrl: string;
    enabled: boolean;
    onFailure: boolean;
    onPolicyBlock: boolean;
    onHitl: boolean;
  },
) {
  const db = getDb();
  const existing = await db.get(`SELECT workspace_id FROM workspace_webhooks WHERE workspace_id = ?`, [workspaceId]);
  const ts = nowIso();
  if (existing) {
    await db.run(
      `UPDATE workspace_webhooks
       SET webhook_url = ?, enabled = ?, on_failure = ?, on_policy_block = ?, on_hitl = ?, updated_at = ?
       WHERE workspace_id = ?`,
      [input.webhookUrl, input.enabled ? 1 : 0, input.onFailure ? 1 : 0, input.onPolicyBlock ? 1 : 0, input.onHitl ? 1 : 0, ts, workspaceId],
    );
  } else {
    await db.run(
      `INSERT INTO workspace_webhooks (workspace_id, webhook_url, enabled, on_failure, on_policy_block, on_hitl, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [workspaceId, input.webhookUrl, input.enabled ? 1 : 0, input.onFailure ? 1 : 0, input.onPolicyBlock ? 1 : 0, input.onHitl ? 1 : 0, ts],
    );
  }
  return getWebhookConfig(workspaceId);
}

export async function dispatchWorkspaceWebhook(params: {
  workspaceId: string;
  eventType: WebhookEventType;
  title: string;
  detail: Record<string, unknown>;
  force?: boolean;
}): Promise<{ sent: boolean; status: string }> {
  const cfg = await getWebhookConfig(params.workspaceId);
  if (!cfg.webhookUrl) {
    return { sent: false, status: "No webhook URL configured" };
  }
  if (!params.force && !cfg.enabled) {
    return { sent: false, status: "Webhook disabled" };
  }
  if (!params.force) {
    if (params.eventType === "workflow.failed" && !cfg.onFailure) return { sent: false, status: "Ignored by trigger filter" };
    if (params.eventType === "governance.blocked" && !cfg.onPolicyBlock) return { sent: false, status: "Ignored by trigger filter" };
    if (params.eventType === "approval.requested" && !cfg.onHitl) return { sent: false, status: "Ignored by trigger filter" };
  }

  let statusLabel = "delivered";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(cfg.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-AgentProof-Event": params.eventType },
      body: JSON.stringify({
        source: "AgentProof Control Tower",
        workspaceId: params.workspaceId,
        event: params.eventType,
        title: params.title,
        detail: params.detail,
        sentAt: nowIso(),
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    statusLabel = res.ok ? `HTTP ${res.status} OK` : `HTTP ${res.status}`;
  } catch (err: any) {
    statusLabel = `Delivery failed: ${String(err?.message ?? "network error").slice(0, 80)}`;
  }

  const db = getDb();
  const exists = await db.get(`SELECT workspace_id FROM workspace_webhooks WHERE workspace_id = ?`, [params.workspaceId]);
  if (exists) {
    await db.run(`UPDATE workspace_webhooks SET last_status = ?, last_sent_at = ? WHERE workspace_id = ?`, [
      statusLabel,
      nowIso(),
      params.workspaceId,
    ]);
  }
  return { sent: statusLabel.includes("OK"), status: statusLabel };
}
