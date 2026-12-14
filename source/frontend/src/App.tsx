import { useCallback, useEffect, useState } from "react";
import { Toaster } from "sonner";
import { ControlTowerLayout, type NavKey } from "@/layouts/ControlTowerLayout";
import { OverviewPage } from "@/pages/OverviewPage";
import { AgentsPage } from "@/pages/AgentsPage";
import { WorkflowsPage } from "@/pages/WorkflowsPage";
import { ObservabilityPage } from "@/pages/ObservabilityPage";
import { GovernancePage } from "@/pages/GovernancePage";
import { ApprovalsPage } from "@/pages/ApprovalsPage";
import { AnalyticsPage } from "@/pages/AnalyticsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { apiHealth, apiRequest, setApiSession } from "@/services/api";
import type { ApprovalItem, RoleName, Workspace } from "@/types";

export function App() {
  const [nav, setNav] = useState<NavKey>("overview");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([
    { id: "ws_core_ops", name: "Core AI Operations", slug: "core-ai-ops", environment: "production" },
  ]);
  const [workspaceId, setWorkspaceId] = useState("ws_core_ops");
  const [role, setRole] = useState<RoleName>("admin");
  const [pendingCount, setPendingCount] = useState(0);
  const [runtimeMode, setRuntimeMode] = useState("simulator");

  const refreshBadges = useCallback(() => {
    apiRequest<{ items: ApprovalItem[] }>("/approvals?status=pending")
      .then((res) => setPendingCount(res.items.length))
      .catch(() => setPendingCount(0));
    apiHealth()
      .then((h) => setRuntimeMode(h.runtimeMode))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setApiSession({ workspaceId, userName: "Pritam Das", userRole: role });
    apiRequest<{ items: Workspace[] }>("/workspaces")
      .then((res) => {
        if (res.items.length > 0) setWorkspaces(res.items);
      })
      .catch(() => {});
    refreshBadges();
  }, [workspaceId, role, refreshBadges]);

  const handleWorkspaceChange = (wsId: string) => {
    setApiSession({ workspaceId: wsId, userName: "Pritam Das", userRole: role });
    setWorkspaceId(wsId);
  };

  const handleRoleChange = (nextRole: RoleName) => {
    setApiSession({ workspaceId, userName: "Pritam Das", userRole: nextRole });
    setRole(nextRole);
  };

  return (
    <>
      <Toaster position="top-right" richColors />
      <ControlTowerLayout
        active={nav}
        onNavigate={(k) => {
          setNav(k);
          refreshBadges();
        }}
        workspaces={workspaces}
        workspaceId={workspaceId}
        onChangeWorkspace={handleWorkspaceChange}
        role={role}
        onChangeRole={handleRoleChange}
        pendingApprovalsCount={pendingCount}
        runtimeMode={runtimeMode}
      >
        {nav === "overview" && <OverviewPage workspaceId={workspaceId} onNavigate={setNav} />}
        {nav === "agents" && <AgentsPage workspaceId={workspaceId} />}
        {nav === "workflows" && <WorkflowsPage workspaceId={workspaceId} />}
        {nav === "observability" && <ObservabilityPage workspaceId={workspaceId} />}
        {nav === "governance" && <GovernancePage workspaceId={workspaceId} />}
        {nav === "approvals" && (
          <ApprovalsPage workspaceId={workspaceId} onApprovalsChanged={refreshBadges} />
        )}
        {nav === "analytics" && <AnalyticsPage workspaceId={workspaceId} />}
        {nav === "settings" && (
          <SettingsPage workspaceId={workspaceId} onSettingsUpdated={refreshBadges} />
        )}
      </ControlTowerLayout>
    </>
  );
}

export default App;
