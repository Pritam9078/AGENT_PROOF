import { useCallback, useEffect, useState } from "react";
import { Toaster, toast } from "sonner";
import { ControlTowerLayout, type NavKey } from "@/layouts/ControlTowerLayout";
import { HomePage } from "@/pages/HomePage";
import { LoginPage } from "@/pages/LoginPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { AgentsPage } from "@/pages/AgentsPage";
import { WorkflowsPage } from "@/pages/WorkflowsPage";
import { ObservabilityPage } from "@/pages/ObservabilityPage";
import { GovernancePage } from "@/pages/GovernancePage";
import { ApprovalsPage } from "@/pages/ApprovalsPage";
import { AnalyticsPage } from "@/pages/AnalyticsPage";
import { EvalsPage } from "@/pages/EvalsPage";
import { AdminPage } from "@/pages/AdminPage";
import { SettingsPage } from "@/pages/SettingsPage";
import {
  apiHealth,
  apiRequest,
  authApi,
  getStoredToken,
  setApiSession,
  setOnUnauthorized,
  setStoredToken,
  type AuthenticatedUser,
  type AuthResponse,
} from "@/services/api";
import type { ApprovalItem, Workspace } from "@/types";

export function App() {
  const [authUser, setAuthUser] = useState<AuthenticatedUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [viewMode, setViewMode] = useState<"home" | "login" | "tower">("home");
  const [nav, setNav] = useState<NavKey>("overview");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([
    { id: "ws_core_ops", name: "Core AI Operations", slug: "core-ai-ops", environment: "production" },
  ]);
  const [workspaceId, setWorkspaceId] = useState("ws_core_ops");
  const [pendingCount, setPendingCount] = useState(0);
  const [runtimeMode, setRuntimeMode] = useState("simulator");

  useEffect(() => {
    setOnUnauthorized(() => {
      setAuthUser(null);
      setViewMode("login");
    });

    const token = getStoredToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }

    authApi
      .me()
      .then((res) => {
        setAuthUser(res.user);
        setWorkspaceId(res.user.workspaceId);
        setApiSession({
          workspaceId: res.user.workspaceId,
          userName: res.user.name,
          userRole: res.user.role,
        });
        setViewMode("tower");
      })
      .catch(() => {
        setStoredToken(null);
        setAuthUser(null);
      })
      .finally(() => setAuthChecking(false));

    return () => setOnUnauthorized(null);
  }, []);

  const refreshWorkspaces = useCallback(() => {
    if (!authUser) return;
    apiRequest<{ items: Workspace[] }>("/workspaces")
      .then((res) => {
        if (res.items.length > 0) setWorkspaces(res.items);
      })
      .catch(() => {});
  }, [authUser]);

  const refreshBadges = useCallback(() => {
    if (!authUser) return;
    apiRequest<{ items: ApprovalItem[] }>("/approvals?status=pending")
      .then((res) => setPendingCount(res.items.length))
      .catch(() => setPendingCount(0));
    apiHealth()
      .then((h) => setRuntimeMode(h.runtimeMode))
      .catch(() => {});
  }, [authUser]);

  useEffect(() => {
    if (!authUser) return;
    setApiSession({ workspaceId, userName: authUser.name, userRole: authUser.role });
    refreshWorkspaces();
    refreshBadges();
  }, [authUser, workspaceId, refreshWorkspaces, refreshBadges]);

  const handleAuthenticated = (auth: AuthResponse) => {
    setAuthUser(auth.user);
    setWorkspaceId(auth.user.workspaceId);
    setNav("overview");
    setViewMode("tower");
  };

  const handleWorkspaceChange = (wsId: string) => {
    if (authUser) {
      setApiSession({ workspaceId: wsId, userName: authUser.name, userRole: authUser.role });
    }
    setWorkspaceId(wsId);
  };

  const handleLogout = async () => {
    setViewMode("home");
    setAuthUser(null);
    await authApi.logout();
    toast.success("Signed out cleanly.");
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Verifying AgentProof session…
      </div>
    );
  }

  if (viewMode === "home") {
    return (
      <>
        <Toaster position="bottom-right" richColors />
        <HomePage
          isAuthenticated={Boolean(authUser)}
          onEnterLogin={() => setViewMode("login")}
          onEnterControlTower={() => setViewMode(authUser ? "tower" : "login")}
        />
      </>
    );
  }

  if (!authUser) {
    return (
      <>
        <Toaster position="bottom-right" richColors />
        <LoginPage onAuthenticated={handleAuthenticated} onBackHome={() => setViewMode("home")} />
      </>
    );
  }

  return (
    <>
      <Toaster position="bottom-right" richColors />
      <ControlTowerLayout
        active={nav}
        onNavigate={(k) => {
          setNav(k);
          refreshBadges();
        }}
        workspaces={workspaces}
        workspaceId={workspaceId}
        onChangeWorkspace={handleWorkspaceChange}
        user={authUser}
        onLogout={handleLogout}
        onViewHome={() => setViewMode("home")}
        pendingApprovalsCount={pendingCount}
        runtimeMode={runtimeMode}
      >
        {nav === "overview" && <OverviewPage workspaceId={workspaceId} onNavigate={setNav} />}
        {nav === "agents" && <AgentsPage workspaceId={workspaceId} />}
        {nav === "workflows" && (
          <WorkflowsPage workspaceId={workspaceId} onWorkflowChanged={refreshBadges} />
        )}
        {nav === "observability" && <ObservabilityPage workspaceId={workspaceId} />}
        {nav === "governance" && <GovernancePage workspaceId={workspaceId} />}
        {nav === "approvals" && (
          <ApprovalsPage workspaceId={workspaceId} onApprovalsChanged={refreshBadges} />
        )}
        {nav === "analytics" && <AnalyticsPage workspaceId={workspaceId} />}
        {nav === "evals" && <EvalsPage workspaceId={workspaceId} />}
        {nav === "admin" && authUser.role === "admin" && (
          <AdminPage
            workspaceId={workspaceId}
            currentUserId={authUser.id}
            onWorkspacesUpdated={refreshWorkspaces}
          />
        )}
        {nav === "settings" && (
          <SettingsPage workspaceId={workspaceId} onSettingsUpdated={refreshBadges} />
        )}
      </ControlTowerLayout>
    </>
  );
}

export default App;
