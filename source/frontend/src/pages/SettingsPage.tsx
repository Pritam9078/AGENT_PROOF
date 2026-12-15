import { useEffect, useState } from "react";
import { KeyRound, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import {
  ErrorState,
  LoadingState,
  PageHeader,
  PillButton,
  SectionHeading,
  StatusBadge,
} from "@/components/ap/Kit";
import { DataTable, type Column } from "@/components/ap/DataTable";
import { Modal } from "@/components/ui/Modal";
import { apiRequest, authApi, getCachedApi } from "@/services/api";
import type { RoleName } from "@/types";

interface SettingsResponse {
  workspace: { id: string; name: string; slug: string; environment: string };
  settings: {
    providerMode: "simulator" | "groq" | "openai_compat";
    defaultModel: string;
    apiEndpoint: string;
    hitlAutoEscalate: boolean;
    notifyOnFailure: boolean;
    notifyOnPolicyHit: boolean;
    notifyOnApproval: boolean;
    retentionDays: number;
    liveApiKeyConfigured: boolean;
    groqKeyConfigured?: boolean;
  };
  users: Array<{
    id: string;
    name: string;
    email: string;
    role: RoleName;
    status: string;
  }>;
}

export function SettingsPage({
  workspaceId,
  userRole,
  onSettingsUpdated,
}: {
  workspaceId: string;
  userRole: RoleName;
  onSettingsUpdated: () => void;
}) {
  const isAdmin = userRole === "admin";
  const initialCached = getCachedApi<SettingsResponse>("/settings", workspaceId);
  const [data, setData] = useState<SettingsResponse | null>(initialCached);
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);

  const [wsName, setWsName] = useState(initialCached?.workspace.name ?? "");
  const [envName, setEnvName] = useState(initialCached?.workspace.environment ?? "production");
  const [providerMode, setProviderMode] = useState<"simulator" | "groq" | "openai_compat">(
    initialCached?.settings?.providerMode ?? "simulator",
  );
  const [defaultModel, setDefaultModel] = useState(initialCached?.settings?.defaultModel ?? "openai/gpt-oss-20b");
  const [apiEndpoint, setApiEndpoint] = useState(initialCached?.settings?.apiEndpoint ?? "https://api.openai.com/v1");
  const [retentionDays, setRetentionDays] = useState(String(initialCached?.settings?.retentionDays ?? 90));
  const [notifyFailure, setNotifyFailure] = useState(initialCached?.settings?.notifyOnFailure ?? true);
  const [notifyPolicy, setNotifyPolicy] = useState(initialCached?.settings?.notifyOnPolicyHit ?? true);
  const [notifyApproval, setNotifyApproval] = useState(initialCached?.settings?.notifyOnApproval ?? true);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [invName, setInvName] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invRole, setInvRole] = useState<RoleName>("operator");

  const [currPass, setCurrPass] = useState("");
  const [nextPass, setNextPass] = useState("");
  const [updatingPass, setUpdatingPass] = useState(false);

  const load = () => {
    const cached = getCachedApi<SettingsResponse>("/settings", workspaceId);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    apiRequest<SettingsResponse>("/settings")
      .then((res) => {
        setData(res);
        setWsName(res.workspace.name);
        setEnvName(res.workspace.environment);
        if (res.settings) {
          setProviderMode(res.settings.providerMode);
          setDefaultModel(res.settings.defaultModel);
          setApiEndpoint(res.settings.apiEndpoint);
          setRetentionDays(String(res.settings.retentionDays));
          setNotifyFailure(res.settings.notifyOnFailure);
          setNotifyPolicy(res.settings.notifyOnPolicyHit);
          setNotifyApproval(res.settings.notifyOnApproval);
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, [workspaceId]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    try {
      await apiRequest("/settings", {
        method: "PATCH",
        body: JSON.stringify({
          workspaceName: wsName,
          environment: envName,
          providerMode,
          defaultModel,
          apiEndpoint,
          retentionDays: Number(retentionDays),
          notifyOnFailure: notifyFailure,
          notifyOnPolicyHit: notifyPolicy,
          notifyOnApproval: notifyApproval,
        }),
      });
      toast.success("Workspace & provider settings saved");
      load();
      onSettingsUpdated();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const changeUserRole = async (userId: string, role: RoleName) => {
    try {
      await apiRequest(`/settings/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      toast.success(`Updated user role to ${role}`);
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const inviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/settings/users", {
        method: "POST",
        body: JSON.stringify({ name: invName, email: invEmail, role: invRole }),
      });
      toast.success(`Added ${invEmail} as ${invRole}`);
      setInviteOpen(false);
      setInvName("");
      setInvEmail("");
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  if (loading && !data) return <LoadingState label="Loading settings…" />;
  if (error || !data) return <ErrorState title="Could not load settings" description={error ?? "Error"} retry={load} />;

  const userCols: Column<SettingsResponse["users"][number]>[] = [
    { key: "name", header: "Operator", cell: (u) => <span className="font-medium">{u.name}</span> },
    { key: "email", header: "Email", cell: (u) => <span className="mono text-xs">{u.email}</span> },
    {
      key: "role",
      header: "RBAC Role",
      cell: (u) => (
        <select
          value={u.role}
          onChange={(e) => changeUserRole(u.id, e.target.value as RoleName)}
          className="h-8 rounded-full border bg-background px-3 text-xs capitalize"
        >
          <option value="admin">admin</option>
          <option value="operator">operator</option>
          <option value="approver">approver</option>
          <option value="auditor">auditor</option>
        </select>
      ),
    },
    { key: "status", header: "Status", cell: (u) => <StatusBadge status={u.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Provider Configuration"
        description={
          isAdmin
            ? "Manage workspace environment, model provider runtime mode, RBAC team members, and notification preferences."
            : "View workspace environment and provider runtime mode, and manage your account security."
        }
      />

      <form onSubmit={saveSettings} className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border bg-card p-6 shadow-xs space-y-4">
          <SectionHeading title="General Workspace" description="Identity, environment tag, and audit retention" />
          <div>
            <label className="text-xs font-medium text-muted-foreground">Workspace Name</label>
            <input
              value={wsName}
              disabled={!isAdmin}
              onChange={(e) => setWsName(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm disabled:opacity-60"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground">Environment</label>
              <select
                value={envName}
                disabled={!isAdmin}
                onChange={(e) => setEnvName(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm disabled:opacity-60"
              >
                <option value="production">production</option>
                <option value="staging">staging</option>
                <option value="development">development</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Audit Retention (Days)</label>
              <input
                type="number"
                value={retentionDays}
                disabled={!isAdmin}
                onChange={(e) => setRetentionDays(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm disabled:opacity-60"
              />
            </div>
          </div>

          <div className="border-t pt-4 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Notification Preferences
            </div>
            {[
              ["Alert on workflow/step failure", notifyFailure, setNotifyFailure],
              ["Alert on governance policy block", notifyPolicy, setNotifyPolicy],
              ["Alert on HITL approval request", notifyApproval, setNotifyApproval],
            ].map(([label, checked, setter]: any) => (
              <label
                key={label}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                  isAdmin ? "cursor-pointer" : "opacity-60 cursor-not-allowed"
                }`}
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!isAdmin}
                  onChange={(e) => setter(e.target.checked)}
                  className="size-4"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border bg-card p-6 shadow-xs space-y-4">
          <SectionHeading title="Model Providers & Runtime Mode" description="Switch between Deterministic Simulator, Groq Cloud, and OpenAI-Compatible endpoint" />
          <div className="rounded-2xl border bg-secondary/45 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-foreground">Environment Key (`GROQ_API_KEY` / `LLM_API_KEY`)</span>
              <StatusBadge status={data.settings?.liveApiKeyConfigured ? "active" : "offline"} />
            </div>
            <p className="mt-1 text-muted-foreground">
              {data.settings?.liveApiKeyConfigured
                ? data.settings?.groqKeyConfigured
                  ? "GROQ_API_KEY detected in backend environment — Groq Live mode ready."
                  : "Live LLM credentials detected in backend environment."
                : "No GROQ_API_KEY or LLM_API_KEY set — simulator mode runs deterministically with zero external calls."}
            </p>
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground">Execution Runtime Mode</label>
            <select
              value={providerMode}
              disabled={!isAdmin}
              onChange={(e) => {
                const next = e.target.value as "simulator" | "groq" | "openai_compat";
                setProviderMode(next);
                if (next === "groq") {
                  setApiEndpoint("https://api.groq.com/openai/v1");
                  if (defaultModel === "gpt-4o-mini" || defaultModel === "llama-3.3-70b-versatile") {
                    setDefaultModel("openai/gpt-oss-20b");
                  }
                }
              }}
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm disabled:opacity-60"
            >
              <option value="simulator">Deterministic Simulator (Built-in)</option>
              <option value="groq">Groq Cloud (openai/gpt-oss-20b &amp; 120b — Fast Live Runtime)</option>
              <option value="openai_compat">OpenAI-Compatible Live Provider</option>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground">Default Model</label>
              <input
                value={defaultModel}
                disabled={!isAdmin}
                onChange={(e) => setDefaultModel(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm disabled:opacity-60"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">API Base URL</label>
              <input
                value={apiEndpoint}
                disabled={!isAdmin}
                onChange={(e) => setApiEndpoint(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm disabled:opacity-60"
              />
            </div>
          </div>

          {isAdmin ? (
            <div className="flex justify-end pt-3">
              <PillButton type="submit">
                <Save className="size-4" /> Save Configuration
              </PillButton>
            </div>
          ) : (
            <p className="pt-2 text-xs text-muted-foreground">
              Read-only view — workspace configuration and RBAC user management are restricted to administrators.
            </p>
          )}
        </div>
      </form>

      {/* Users & Roles (Admin only) */}
      {isAdmin && (
        <div className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
          <SectionHeading title="Users & Role Management" description="Manage operator access across workspace control planes">
            <PillButton size="sm" onClick={() => setInviteOpen(true)}>
              <Plus className="size-3.5" /> Add Member
            </PillButton>
          </SectionHeading>
          <DataTable caption="Workspace Users" columns={userCols} rows={data.users} rowKey={(u) => u.id} />
        </div>
      )}

      {/* Account Password Update */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setUpdatingPass(true);
          try {
            await authApi.changePassword({ currentPassword: currPass, newPassword: nextPass });
            toast.success("Your account password was updated cleanly.");
            setCurrPass("");
            setNextPass("");
          } catch (err: any) {
            toast.error(err.message);
          } finally {
            setUpdatingPass(false);
          }
        }}
        className="min-w-0 rounded-3xl border bg-card p-4 shadow-xs space-y-4 sm:p-6"
      >
        <SectionHeading
          title="Account Security — Update Password"
          description="Rotate your own operator password without needing administrator intervention"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Current Password</label>
            <input
              type="password"
              required
              value={currPass}
              onChange={(e) => setCurrPass(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">New Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={nextPass}
              onChange={(e) => setNextPass(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <PillButton type="submit" disabled={updatingPass}>
            <KeyRound className="size-3.5" />
            {updatingPass ? "Updating…" : "Update My Password"}
          </PillButton>
        </div>
      </form>

      {isAdmin && (
        <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Add Workspace Operator" description="Assign an RBAC role for AgentProof governance.">
          <form onSubmit={inviteUser} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground">Full Name</label>
              <input
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Email</label>
              <input
                required
                type="email"
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Role</label>
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value as RoleName)}
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-sm"
              >
                <option value="operator">Operator</option>
                <option value="approver">Approver</option>
                <option value="auditor">Auditor</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <PillButton variant="outline" onClick={() => setInviteOpen(false)}>
                Cancel
              </PillButton>
              <PillButton type="submit">Add Operator</PillButton>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
