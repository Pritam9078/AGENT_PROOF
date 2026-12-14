import { useCallback, useEffect, useRef, useState } from "react";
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

type ViewMode = "home" | "login" | "tower";

const VALID_NAV_KEYS: NavKey[] = [
  "overview",
  "agents",
  "workflows",
  "observability",
  "governance",
  "approvals",
  "analytics",
  "evals",
  "admin",
  "settings",
];

function parseRoute(pathname: string): { viewMode: ViewMode; nav: NavKey } {
  const seg = pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  if (!seg || seg === "home") return { viewMode: "home", nav: "overview" };
  if (seg === "login") return { viewMode: "login", nav: "overview" };
  if (VALID_NAV_KEYS.includes(seg as NavKey)) {
    return { viewMode: "tower", nav: seg as NavKey };
  }
  return { viewMode: "home", nav: "overview" };
}

function routeToPath(viewMode: ViewMode, nav: NavKey): string {
  if (viewMode === "home") return "/";
  if (viewMode === "login") return "/login";
  return `/${nav}`;
}

export function App() {
  const initialRoute = parseRoute(window.location.pathname);
  const initialPath = routeToPath(initialRoute.viewMode, initialRoute.nav);

  const [authUser, setAuthUser] = useState<AuthenticatedUser | null>(null);
  const authUserRef = useRef<AuthenticatedUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>(initialRoute.viewMode);
  const [nav, setNav] = useState<NavKey>(initialRoute.nav);
  const [historyStack, setHistoryStack] = useState<string[]>([initialPath]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const historyIdxRef = useRef(0);

  const [workspaces, setWorkspaces] = useState<Workspace[]>([
    { id: "ws_core_ops", name: "Core AI Operations", slug: "core-ai-ops", environment: "production" },
  ]);
  const [workspaceId, setWorkspaceId] = useState("ws_core_ops");
  const [pendingCount, setPendingCount] = useState(0);
  const [runtimeMode, setRuntimeMode] = useState("simulator");

  useEffect(() => {
    authUserRef.current = authUser;
  }, [authUser]);

  const navigateTo = useCallback((nextMode: ViewMode, nextNav: NavKey = "overview", replace = false) => {
    const nextPath = routeToPath(nextMode, nextNav);
    const curPath = window.location.pathname || "/";
    setViewMode(nextMode);
    setNav(nextNav);

    if (replace) {
      window.history.replaceState({ histIdx: historyIdxRef.current, path: nextPath }, "", nextPath);
      setHistoryStack((prev) => {
        const copy = [...prev];
        copy[historyIdxRef.current] = nextPath;
        return copy;
      });
      return;
    }

    if (curPath === nextPath) return;

    const nextIdx = historyIdxRef.current + 1;
    historyIdxRef.current = nextIdx;
    setHistoryIdx(nextIdx);
    setHistoryStack((prev) => [...prev.slice(0, nextIdx), nextPath]);
    window.history.pushState({ histIdx: nextIdx, path: nextPath }, "", nextPath);
  }, []);

  useEffect(() => {
    // Seed initial history state cleanly
    window.history.replaceState({ histIdx: 0, path: initialPath }, "", initialPath);

    setOnUnauthorized(() => {
      setAuthUser(null);
      navigateTo("login", "overview", true);
    });

    const onPopState = (e: PopStateEvent) => {
      const parsed = parseRoute(window.location.pathname);
      const user = authUserRef.current;

      let targetMode = parsed.viewMode;
      let targetNav = parsed.nav;

      if (!user && targetMode === "tower") {
        targetMode = "login";
      } else if (user && targetMode === "login") {
        targetMode = "tower";
        targetNav = "overview";
      } else if (targetNav === "admin" && user?.role !== "admin") {
        targetNav = "overview";
      }

      if (typeof e.state?.histIdx === "number") {
        historyIdxRef.current = e.state.histIdx;
        setHistoryIdx(e.state.histIdx);
      }

      setViewMode(targetMode);
      setNav(targetNav);
    };

    window.addEventListener("popstate", onPopState);

    const token = getStoredToken();
    if (!token) {
      if (initialRoute.viewMode === "tower") {
        navigateTo("login", "overview", true);
      }
      setAuthChecking(false);
      return () => {
        window.removeEventListener("popstate", onPopState);
        setOnUnauthorized(null);
      };
    }

    authApi
      .me()
      .then((res) => {
        authUserRef.current = res.user;
        setAuthUser(res.user);
        setWorkspaceId(res.user.workspaceId);
        setApiSession({
          workspaceId: res.user.workspaceId,
          userName: res.user.name,
          userRole: res.user.role,
        });
        if (initialRoute.viewMode === "tower") {
          const safeNav =
            initialRoute.nav === "admin" && res.user.role !== "admin" ? "overview" : initialRoute.nav;
          navigateTo("tower", safeNav, true);
        } else if (initialRoute.viewMode === "login") {
          navigateTo("tower", "overview", true);
        } else {
          // Opened at `/` while signed in -> push `/overview` so Back returns smoothly to `/`!
          navigateTo("tower", "overview", false);
        }
      })
      .catch(() => {
        setStoredToken(null);
        setAuthUser(null);
        if (initialRoute.viewMode === "tower") {
          navigateTo("login", "overview", true);
        }
      })
      .finally(() => setAuthChecking(false));

    return () => {
      window.removeEventListener("popstate", onPopState);
      setOnUnauthorized(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    authUserRef.current = auth.user;
    setAuthUser(auth.user);
    setWorkspaceId(auth.user.workspaceId);
    navigateTo("tower", "overview");
  };

  const handleWorkspaceChange = (wsId: string) => {
    if (authUser) {
      setApiSession({ workspaceId: wsId, userName: authUser.name, userRole: authUser.role });
    }
    setWorkspaceId(wsId);
  };

  const handleLogout = async () => {
    authUserRef.current = null;
    setAuthUser(null);
    navigateTo("home", "overview");
    await authApi.logout();
    toast.success("Signed out cleanly.");
  };

  const canGoBack = historyIdx > 0;
  const canGoForward = historyIdx < historyStack.length - 1;
  const handleBack = () => {
    if (canGoBack) window.history.back();
  };
  const handleForward = () => {
    if (canGoForward) window.history.forward();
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
          isAdmin={authUser?.role === "admin"}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onBack={handleBack}
          onForward={handleForward}
          onEnterLogin={() => navigateTo("login")}
          onEnterControlTower={() => navigateTo(authUser ? "tower" : "login", "overview")}
          onNavigateModule={(k) => navigateTo(authUser ? "tower" : "login", k)}
        />
      </>
    );
  }

  if (!authUser || viewMode === "login") {
    return (
      <>
        <Toaster position="bottom-right" richColors />
        <LoginPage
          onAuthenticated={handleAuthenticated}
          onBackHome={() => navigateTo("home")}
          canGoForward={canGoForward}
          onForward={handleForward}
        />
      </>
    );
  }

  return (
    <>
      <Toaster position="bottom-right" richColors />
      <ControlTowerLayout
        active={nav}
        onNavigate={(k) => {
          navigateTo("tower", k);
          refreshBadges();
        }}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onBack={handleBack}
        onForward={handleForward}
        workspaces={workspaces}
        workspaceId={workspaceId}
        onChangeWorkspace={handleWorkspaceChange}
        user={authUser}
        onLogout={handleLogout}
        onViewHome={() => navigateTo("home")}
        pendingApprovalsCount={pendingCount}
        runtimeMode={runtimeMode}
      >
        {nav === "overview" && (
          <OverviewPage
            workspaceId={workspaceId}
            onNavigate={(k) => {
              navigateTo("tower", k);
              refreshBadges();
            }}
          />
        )}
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
