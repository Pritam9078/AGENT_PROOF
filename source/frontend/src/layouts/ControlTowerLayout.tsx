import { useState, type ReactNode } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bot,
  CheckSquare,
  GitBranch,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { BrandLogo, cn, PillButton } from "@/components/ap/Kit";
import { Footer } from "@/components/ap/Footer";
import type { AuthenticatedUser } from "@/services/api";
import type { Workspace } from "@/types";

export type NavKey =
  | "overview"
  | "agents"
  | "workflows"
  | "observability"
  | "governance"
  | "approvals"
  | "analytics"
  | "evals"
  | "admin"
  | "settings";

interface NavItem {
  key: NavKey;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: number;
}

export function ControlTowerLayout({
  active,
  onNavigate,
  canGoBack = false,
  canGoForward = false,
  onBack,
  onForward,
  workspaces,
  workspaceId,
  onChangeWorkspace,
  user,
  onLogout,
  onViewHome,
  pendingApprovalsCount,
  runtimeMode,
  children,
}: {
  active: NavKey;
  onNavigate: (k: NavKey) => void;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onBack?: () => void;
  onForward?: () => void;
  workspaces: Workspace[];
  workspaceId: string;
  onChangeWorkspace: (wsId: string) => void;
  user: AuthenticatedUser;
  onLogout: () => void;
  onViewHome?: () => void;
  pendingApprovalsCount: number;
  runtimeMode: string;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const groups: { title: string; items: NavItem[] }[] = [
    {
      title: "Control Tower",
      items: [{ key: "overview", label: "Overview", icon: LayoutDashboard }],
    },
    {
      title: "Orchestration",
      items: [
        { key: "agents", label: "Agents", icon: Bot },
        { key: "workflows", label: "Workflows", icon: GitBranch },
      ],
    },
    {
      title: "Observability & Safety",
      items: [
        { key: "observability", label: "Observability", icon: Activity },
        { key: "governance", label: "Governance", icon: ShieldCheck },
        {
          key: "approvals",
          label: "Human Approvals",
          icon: CheckSquare,
          badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
        },
      ],
    },
    {
      title: "Intelligence & Config",
      items: [
        { key: "analytics", label: "Analytics & Reports", icon: BarChart3 },
        { key: "evals", label: "AgentProof Evals", icon: Sparkles },
        { key: "settings", label: "Settings", icon: Settings },
      ],
    },
    ...(user.role === "admin"
      ? [
          {
            title: "Administration",
            items: [{ key: "admin" as const, label: "Admin Panel", icon: ShieldAlert }],
          },
        ]
      : []),
  ];

  const renderNav = (closeDrawer?: () => void) => (
    <nav className="flex flex-col gap-3.5" aria-label="Control Tower Navigation">
      {groups.map((g) => (
        <div key={g.title}>
          <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {g.title}
          </div>
          <div className="flex flex-col gap-0.5">
            {g.items.map((item) => {
              const isActive = active === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onNavigate(item.key);
                    closeDrawer?.();
                  }}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-sm transition-colors cursor-pointer",
                    isActive
                      ? "bg-primary text-primary-foreground font-medium shadow-xs"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  <item.icon className="size-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                  {item.badge ? (
                    <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-[#8DA6F4] px-1.5 text-[10px] font-semibold text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  const mobileBottomTabs: { key: NavKey; label: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    { key: "overview", label: "Overview", icon: LayoutDashboard },
    { key: "agents", label: "Agents", icon: Bot },
    { key: "workflows", label: "Workflows", icon: GitBranch },
    {
      key: "approvals",
      label: "Approvals",
      icon: CheckSquare,
      badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
    },
  ];

  const activeLabel =
    groups.flatMap((g) => g.items).find((i) => i.key === active)?.label ?? "Control Tower";

  return (
    <div className="flex min-h-dvh bg-background">
      {/* Desktop sticky sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r bg-card/75 px-4 py-5 backdrop-blur lg:flex">
        <div className="px-2">
          <BrandLogo onClick={() => onNavigate("overview")} />
        </div>
        <div className="mt-6 flex-1 overflow-y-auto">{renderNav()}</div>
      </aside>

      {/* Mobile slide-over drawer (workspace switcher + full 10 modules + user/logout) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Control Tower Menu">
          <div className="fixed inset-0 bg-black/40 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 flex h-dvh w-[min(20rem,84vw)] flex-col bg-card px-4 py-4 shadow-xl">
            <div className="flex items-center justify-between px-1">
              <BrandLogo onClick={() => { onNavigate("overview"); setMobileOpen(false); }} />
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                className="grid size-9 place-items-center rounded-full border text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Mobile workspace & session summary */}
            <div className="mt-4 space-y-2.5 rounded-2xl border bg-secondary/40 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium text-foreground">{user.name}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{user.email}</div>
                </div>
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                  {user.role}
                </span>
              </div>
              <div>
                <label className="sr-only" htmlFor="mobile-ws-select">
                  Workspace
                </label>
                <select
                  id="mobile-ws-select"
                  value={workspaceId}
                  onChange={(e) => onChangeWorkspace(e.target.value)}
                  className="h-9 w-full rounded-full border bg-card px-3 text-xs font-medium text-foreground outline-none focus:ring-2 focus:ring-ring"
                >
                  {workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.environment})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-[var(--risk-low)]" />
                  {runtimeMode === "groq"
                    ? "Groq Live Runtime"
                    : runtimeMode === "openai_compat"
                      ? "Live Provider"
                      : "Simulator Mode"}
                </span>
              </div>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto pr-1">{renderNav(() => setMobileOpen(false))}</div>

            <div className="mt-3 flex gap-2 border-t pt-3">
              {onViewHome && (
                <PillButton
                  variant="outline"
                  size="sm"
                  className="flex-1 justify-center"
                  onClick={() => {
                    setMobileOpen(false);
                    onViewHome();
                  }}
                >
                  <Home className="size-3.5" /> Home
                </PillButton>
              )}
              <PillButton
                variant="outline"
                size="sm"
                className="flex-1 justify-center"
                onClick={() => {
                  setMobileOpen(false);
                  onLogout();
                }}
              >
                <LogOut className="size-3.5" /> Sign Out
              </PillButton>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="aurora-glow h-72" />
        <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur">
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <PillButton
                variant="outline"
                size="sm"
                className="size-9 px-0 lg:hidden"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
              >
                <Menu className="size-4" />
              </PillButton>
              <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Page History Navigation">
                <PillButton
                  variant="outline"
                  size="sm"
                  className="size-8 px-0 sm:size-9"
                  disabled={!canGoBack}
                  onClick={onBack}
                  title="Go back"
                  aria-label="Go back"
                >
                  <ArrowLeft className="size-3.5 sm:size-4" />
                </PillButton>
                <PillButton
                  variant="outline"
                  size="sm"
                  className="size-8 px-0 sm:size-9"
                  disabled={!canGoForward}
                  onClick={onForward}
                  title="Go forward"
                  aria-label="Go forward"
                >
                  <ArrowRight className="size-3.5 sm:size-4" />
                </PillButton>
              </div>
              <span className="truncate font-display text-sm font-medium text-foreground sm:hidden">
                {activeLabel}
              </span>
              <label className="sr-only" htmlFor="ws-select">
                Workspace
              </label>
              <select
                id="ws-select"
                value={workspaceId}
                onChange={(e) => onChangeWorkspace(e.target.value)}
                className="hidden h-9 max-w-[240px] truncate rounded-full border bg-card px-3.5 text-sm font-medium text-foreground outline-none focus:ring-2 focus:ring-ring sm:block"
              >
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.environment})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground xl:inline-flex">
                <span className="size-1.5 rounded-full bg-[var(--risk-low)]" />
                {runtimeMode === "groq"
                  ? "Groq Live Runtime"
                  : runtimeMode === "openai_compat"
                    ? "Live Provider Mode"
                    : "Simulation Runtime"}
              </span>

              {pendingApprovalsCount > 0 && (
                <PillButton variant="outline" size="sm" onClick={() => onNavigate("approvals")}>
                  <span className="size-2 rounded-full bg-[var(--risk-medium)]" />
                  <span className="sm:hidden">{pendingApprovalsCount}</span>
                  <span className="hidden sm:inline">
                    {pendingApprovalsCount} Pending Approval{pendingApprovalsCount > 1 ? "s" : ""}
                  </span>
                </PillButton>
              )}

              <div
                className="hidden h-9 items-center gap-2 rounded-full border bg-card px-3 text-xs md:flex"
                title={user.email}
              >
                <span className="font-medium text-foreground">{user.name}</span>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                  {user.role}
                </span>
              </div>

              {onViewHome && (
                <PillButton variant="outline" size="sm" onClick={onViewHome} aria-label="Public Home">
                  <Home className="size-3.5" />
                  <span className="hidden sm:inline">Home</span>
                </PillButton>
              )}

              <PillButton
                variant="outline"
                size="sm"
                className="hidden sm:inline-flex"
                onClick={onLogout}
                aria-label="Sign out"
              >
                <LogOut className="size-3.5" />
                Sign Out
              </PillButton>
            </div>
          </div>
        </header>

        <main className="relative z-10 mx-auto w-full max-w-[1400px] min-w-0 flex-1 px-3.5 py-5 sm:px-6 sm:py-6 lg:px-8">
          {children}
        </main>
        <Footer
          variant="compact"
          isAuthenticated
          isAdmin={user.role === "admin"}
          onNavigateModule={onNavigate}
        />

        {/* Dedicated Mobile Bottom Tab Bar (< lg) */}
        <nav
          aria-label="Mobile Quick Navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
            {mobileBottomTabs.map((tab) => {
              const isActive = active === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => onNavigate(tab.key)}
                  className={cn(
                    "relative flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[10px] font-medium transition-colors cursor-pointer",
                    isActive ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  <tab.icon className="size-4" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.badge ? (
                    <span className="absolute top-1 right-2.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#8DA6F4] px-1 text-[9px] font-bold text-white">
                      {tab.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
            >
              <Menu className="size-4" aria-hidden="true" />
              <span>More</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
