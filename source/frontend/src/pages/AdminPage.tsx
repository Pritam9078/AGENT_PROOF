import { useEffect, useState } from "react";
import {
  Building2,
  Download,
  FileJson,
  KeyRound,
  Plus,
  Send,
  ShieldBan,
  ShieldCheck,
  UserCheck,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import {
  ErrorState,
  fmtTime,
  LoadingState,
  PageHeader,
  PillButton,
  SectionHeading,
  StatCard,
  StatusBadge,
} from "@/components/ap/Kit";
import { DataTable, type Column } from "@/components/ap/DataTable";
import { Modal } from "@/components/ui/Modal";
import { apiDownload, apiRequest, getCachedApi } from "@/services/api";
import type { RoleName, Workspace } from "@/types";

interface AdminOverviewResponse {
  sessions: Array<{
    id: string;
    user_id: string;
    workspace_id: string;
    expires_at: string;
    created_at: string;
    user_name: string;
    user_email: string;
    user_role: RoleName;
    user_status: string;
  }>;
  workspaces: Workspace[];
  users: Array<{
    id: string;
    name: string;
    email: string;
    role: RoleName;
    status: "active" | "suspended";
    created_at: string;
  }>;
  webhook: {
    workspaceId: string;
    webhookUrl: string;
    enabled: boolean;
    onFailure: boolean;
    onPolicyBlock: boolean;
    onHitl: boolean;
    lastStatus: string | null;
    lastSentAt: string | null;
  };
  system: {
    databaseKind: string;
    runtimeMode: string;
    groqConfigured: boolean;
    defaultModel: string;
    auditChainValid: boolean;
    auditRecordCount: number;
  };
}

export function AdminPage({
  workspaceId,
  currentUserId,
  onWorkspacesUpdated,
}: {
  workspaceId: string;
  currentUserId: string;
  onWorkspacesUpdated: () => void;
}) {
  const initialCached = getCachedApi<AdminOverviewResponse>("/admin/overview", workspaceId);
  const [data, setData] = useState<AdminOverviewResponse | null>(initialCached);
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);

  // Create workspace modal
  const [wsOpen, setWsOpen] = useState(false);
  const [wsName, setWsName] = useState("");
  const [wsEnv, setWsEnv] = useState<"production" | "staging" | "development">("staging");

  // Password reset modal
  const [resetTarget, setResetTarget] = useState<{ id: string; name: string; email: string } | null>(null);
  const [newPassword, setNewPassword] = useState("");

  // Webhook form state
  const [webhookUrl, setWebhookUrl] = useState(initialCached?.webhook.webhookUrl ?? "");
  const [webhookEnabled, setWebhookEnabled] = useState(initialCached?.webhook.enabled ?? false);
  const [onFailure, setOnFailure] = useState(initialCached?.webhook.onFailure ?? true);
  const [onPolicyBlock, setOnPolicyBlock] = useState(initialCached?.webhook.onPolicyBlock ?? true);
  const [onHitl, setOnHitl] = useState(initialCached?.webhook.onHitl ?? true);

  const load = () => {
    const cached = getCachedApi<AdminOverviewResponse>("/admin/overview", workspaceId);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    apiRequest<AdminOverviewResponse>("/admin/overview")
      .then((res) => {
        setData(res);
        setWebhookUrl(res.webhook.webhookUrl);
        setWebhookEnabled(res.webhook.enabled);
        setOnFailure(res.webhook.onFailure);
        setOnPolicyBlock(res.webhook.onPolicyBlock);
        setOnHitl(res.webhook.onHitl);
      })
      .catch((e) => {
        if (!getCachedApi("/admin/overview", workspaceId)) setError(e.message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [workspaceId]);

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await apiRequest(`/admin/sessions/${sessionId}/revoke`, { method: "POST" });
      toast.success(`Revoked active session ${sessionId}`);
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleToggleUserStatus = async (userId: string, nextStatus: "active" | "suspended") => {
    try {
      await apiRequest(`/admin/users/${userId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.success(`User marked ${nextStatus}`);
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiRequest(`/admin/users/${resetTarget.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ newPassword }),
      });
      toast.success(`Password reset & active sessions revoked for ${resetTarget.email}`);
      setResetTarget(null);
      setNewPassword("");
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiRequest<Workspace>("/admin/workspaces", {
        method: "POST",
        body: JSON.stringify({ name: wsName, environment: wsEnv }),
      });
      toast.success(`Created workspace "${created.name}" (${created.environment})`);
      setWsOpen(false);
      setWsName("");
      setData((prev) => (prev ? { ...prev, workspaces: [...prev.workspaces, created] } : prev));
      onWorkspacesUpdated();
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/admin/webhook", {
        method: "PUT",
        body: JSON.stringify({
          webhookUrl,
          enabled: webhookEnabled,
          onFailure,
          onPolicyBlock,
          onHitl,
        }),
      });
      toast.success("Webhook alert configuration saved");
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleTestWebhook = async () => {
    try {
      const res = await apiRequest<{ sent: boolean; status: string }>("/admin/webhook/test", { method: "POST" });
      if (res.sent) toast.success(`Webhook delivered (${res.status})`);
      else toast.info(`Webhook test result: ${res.status}`);
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleExport = async (format: "csv" | "json") => {
    try {
      const ext = format === "csv" ? "csv" : "json";
      await apiDownload(`/governance/audit/export?format=${format}`, `agentproof-${format}-${workspaceId}.${ext}`);
      toast.success(`Downloaded ${format.toUpperCase()} audit bundle`);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  if (loading && !data) return <LoadingState label="Loading Admin Control Panel…" />;
  if (error || !data) return <ErrorState title="Admin access required" description={error ?? "Error"} retry={load} />;

  const sessionCols: Column<AdminOverviewResponse["sessions"][number]>[] = [
    {
      key: "user",
      header: "Operator",
      cell: (s) => (
        <div>
          <div className="font-medium text-foreground">{s.user_name}</div>
          <div className="mono text-[11px] text-muted-foreground">{s.user_email}</div>
        </div>
      ),
    },
    { key: "role", header: "Role", cell: (s) => <span className="text-xs font-semibold uppercase">{s.user_role}</span> },
    { key: "ws", header: "Workspace", cell: (s) => <span className="mono text-xs">{s.workspace_id}</span> },
    { key: "created", header: "Issued", cell: (s) => <span className="text-xs text-muted-foreground">{fmtTime(s.created_at)}</span> },
    {
      key: "action",
      header: "Control",
      cell: (s) => (
        <PillButton size="sm" variant="outline" onClick={() => handleRevokeSession(s.id)}>
          <ShieldBan className="size-3.5" /> Force Revoke
        </PillButton>
      ),
    },
  ];

  const userCols: Column<AdminOverviewResponse["users"][number]>[] = [
    { key: "name", header: "User", cell: (u) => <span className="font-medium">{u.name}</span> },
    { key: "email", header: "Email", cell: (u) => <span className="mono text-xs">{u.email}</span> },
    { key: "role", header: "Role", cell: (u) => <span className="text-xs font-semibold uppercase">{u.role}</span> },
    {
      key: "status",
      header: "Account State",
      cell: (u) => <StatusBadge status={u.status === "active" ? "active" : "blocked"} />,
    },
    {
      key: "controls",
      header: "Admin Actions",
      cell: (u) => (
        <div className="flex flex-wrap gap-1.5">
          {u.id !== currentUserId && (
            <PillButton
              size="sm"
              variant="outline"
              onClick={() => handleToggleUserStatus(u.id, u.status === "active" ? "suspended" : "active")}
            >
              {u.status === "active" ? <UserX className="size-3.5" /> : <UserCheck className="size-3.5" />}
              {u.status === "active" ? "Suspend" : "Activate"}
            </PillButton>
          )}
          <PillButton
            size="sm"
            variant="outline"
            onClick={() => {
              setResetTarget({ id: u.id, name: u.name, email: u.email });
              setNewPassword("");
            }}
          >
            <KeyRound className="size-3.5" /> Reset Password
          </PillButton>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Control Panel"
        description="Enterprise administration: inspect & revoke live sessions, manage account status, provision workspaces, configure webhook alerts, and export governance certificates."
        actions={
          <>
            <PillButton variant="outline" onClick={() => handleExport("csv")}>
              <Download className="size-4" /> Export Audit CSV
            </PillButton>
            <PillButton variant="outline" onClick={() => handleExport("json")}>
              <FileJson className="size-4" /> Proof Certificate (JSON)
            </PillButton>
            <PillButton onClick={() => setWsOpen(true)}>
              <Plus className="size-4" /> New Workspace
            </PillButton>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Persistence Engine"
          value={data.system.databaseKind === "postgres" ? "Supabase PostgreSQL" : "SQLite WAL"}
          tone="ok"
          sub="Verified active storage"
        />
        <StatCard
          label="Active Operator Sessions"
          value={data.sessions.length}
          sub="Revocable bearer tokens"
        />
        <StatCard
          label="Provisioned Workspaces"
          value={data.workspaces.length}
          sub="Tenant-isolated planes"
        />
        <StatCard
          label="Audit Ledger Integrity"
          value={data.system.auditChainValid ? "SHA-256 + PQC" : "Tamper Alert"}
          tone={data.system.auditChainValid ? "ok" : "bad"}
          sub={`${data.system.auditRecordCount} quantum-attested records`}
        />
      </div>

      {/* Active Sessions */}
      <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
        <SectionHeading
          title="Active Login Sessions"
          description="Monitor live Bearer sessions across workspaces and immediately revoke compromised or idle tokens"
        />
        <DataTable caption="Active Sessions" columns={sessionCols} rows={data.sessions} rowKey={(s) => s.id} pageSize={6} />
      </div>

      {/* User Status & Password Resets */}
      <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
        <SectionHeading
          title="Operator Accounts & Security Controls"
          description="Suspend accounts, restore access, or force scrypt password resets"
        />
        <DataTable caption="Workspace Users Admin" columns={userCols} rows={data.users} rowKey={(u) => u.id} />
      </div>

      {/* Workspaces + Webhook Delivery */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs space-y-4 sm:p-6">
          <SectionHeading title="Provisioned Workspaces" description="Isolated Control Tower environments">
            <PillButton size="sm" variant="outline" onClick={() => setWsOpen(true)}>
              <Building2 className="size-3.5" /> Add Workspace
            </PillButton>
          </SectionHeading>
          <div className="space-y-2.5">
            {data.workspaces.map((w) => (
              <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-secondary/35 px-4 py-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-foreground">{w.name}</div>
                  <div className="mono break-all text-[11px] text-muted-foreground">{w.id} · slug: {w.slug}</div>
                </div>
                <StatusBadge status={w.environment === "production" ? "active" : "pending"} />
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleSaveWebhook} className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs space-y-4 sm:p-6">
          <SectionHeading
            title="Real-Time Webhook Alerts"
            description="Dispatch signed JSON events to Slack, Discord, or SIEM endpoints"
          />
          <div>
            <label className="text-xs font-medium text-muted-foreground">Destination Webhook URL</label>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              ["Enable Webhook Dispatch", webhookEnabled, setWebhookEnabled],
              ["Trigger on Workflow Failure", onFailure, setOnFailure],
              ["Trigger on Guardrail/Policy Block", onPolicyBlock, setOnPolicyBlock],
              ["Trigger on HITL Approval Request", onHitl, setOnHitl],
            ].map(([label, val, setter]: any) => (
              <label key={label} className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs cursor-pointer">
                <span>{label}</span>
                <input type="checkbox" checked={val} onChange={(e) => setter(e.target.checked)} className="size-4" />
              </label>
            ))}
          </div>
          {data.webhook.lastStatus && (
            <div className="rounded-xl border bg-secondary/40 px-3 py-2 text-[11px] text-muted-foreground">
              Last delivery: <strong className="text-foreground">{data.webhook.lastStatus}</strong>
              {data.webhook.lastSentAt ? ` at ${fmtTime(data.webhook.lastSentAt)}` : ""}
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <PillButton type="button" variant="outline" onClick={handleTestWebhook}>
              <Send className="size-3.5" /> Test Delivery
            </PillButton>
            <PillButton type="submit">
              <ShieldCheck className="size-3.5" /> Save Webhook
            </PillButton>
          </div>
        </form>
      </div>

      {/* Create Workspace Modal */}
      <Modal
        open={wsOpen}
        onClose={() => setWsOpen(false)}
        title="Provision Isolated Workspace"
        description="Create a new multi-agent governance boundary with isolated agents, workflows, and SHA-256 audit chain."
      >
        <form onSubmit={handleCreateWorkspace} className="space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Workspace Name</label>
            <input
              required
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder="e.g. R&D Security Ops"
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Environment Tier</label>
            <select
              value={wsEnv}
              onChange={(e) => setWsEnv(e.target.value as any)}
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
            >
              <option value="production">production</option>
              <option value="staging">staging</option>
              <option value="development">development</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <PillButton variant="outline" onClick={() => setWsOpen(false)}>
              Cancel
            </PillButton>
            <PillButton type="submit">Create Workspace</PillButton>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password — ${resetTarget?.name ?? ""}`}
        description="Issues a fresh scrypt credential hash and revokes all active sessions for this user."
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground">New Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new strong password…"
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <PillButton variant="outline" onClick={() => setResetTarget(null)}>
              Cancel
            </PillButton>
            <PillButton type="submit">Update Password</PillButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
