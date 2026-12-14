import { useState, type FormEvent } from "react";
import { KeyRound, Lock, ShieldCheck, UserPlus } from "lucide-react";
import { BrandLogo, PillButton, StatusBadge } from "@/components/ap/Kit";
import { authApi, type AuthResponse } from "@/services/api";
import { toast } from "sonner";

const DEMO_ACCOUNTS = [
  {
    name: "Pritam Das",
    email: "pritam@agentproof.dev",
    role: "admin" as const,
    scope: "Full Control Tower access, settings, agent registration & governance",
  },
  {
    name: "Elena Vance",
    email: "elena@agentproof.dev",
    role: "operator" as const,
    scope: "Execute workflows, manage agents & view observability traces",
  },
  {
    name: "Marcus Chen",
    email: "marcus@agentproof.dev",
    role: "approver" as const,
    scope: "Approve or reject high-risk HITL tool execution gates",
  },
  {
    name: "Sora Patel",
    email: "sora@agentproof.dev",
    role: "auditor" as const,
    scope: "Read-only inspection & cryptographic audit chain verification",
  },
];

export function LoginPage({
  onAuthenticated,
  onBackHome,
}: {
  onAuthenticated: (auth: AuthResponse) => void;
  onBackHome?: () => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("pritam@agentproof.dev");
  const [password, setPassword] = useState("AgentProof!2026");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const auth =
        mode === "login"
          ? await authApi.login({ email, password })
          : await authApi.register({ name, email, password });
      toast.success(`Signed in as ${auth.user.name} (${auth.user.role})`);
      onAuthenticated(auth);
    } catch (err: any) {
      setError(err.message ?? "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (demoEmail: string) => {
    setLoading(true);
    setError(null);
    try {
      const auth = await authApi.login({ email: demoEmail, password: "AgentProof!2026" });
      toast.success(`Signed in as ${auth.user.name} (${auth.user.role})`);
      onAuthenticated(auth);
    } catch (err: any) {
      setError(err.message ?? "Demo login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="aurora-glow h-96" />

      <div className="relative z-10 grid w-full max-w-4xl gap-6 lg:grid-cols-12">
        {/* Left Auth Card */}
        <div className="rounded-3xl border bg-card/90 p-7 shadow-sm backdrop-blur lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <BrandLogo onClick={onBackHome} />
            <div className="flex items-center gap-2">
              {onBackHome && (
                <button
                  type="button"
                  onClick={onBackHome}
                  className="rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  ← Back Home
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3 py-1 text-xs font-medium text-foreground">
                <Lock className="size-3.5 text-primary" />
                RBAC Session Auth
              </span>
            </div>
          </div>

          <h1 className="mt-6 font-display text-2xl font-medium tracking-tight text-foreground">
            {mode === "login" ? "Sign in to Control Tower" : "Create Operator Account"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "login"
              ? "Authenticate with your workspace operator credentials to receive a signed session token."
              : "Register a new operator in Core AI Operations (defaults to Operator RBAC role)."}
          </p>

          <div className="mt-5 inline-flex rounded-full border bg-secondary/40 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                mode === "login" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
                setPassword("");
              }}
              className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                mode === "register" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              Register Operator
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-2xl border border-[var(--risk-critical)]/30 bg-[var(--risk-critical)]/10 px-4 py-2.5 text-xs font-medium text-[var(--risk-critical)]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === "register" && (
              <div>
                <label className="text-xs font-medium text-muted-foreground" htmlFor="auth-name">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-muted-foreground" htmlFor="auth-email">
                Work Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@agentproof.dev"
                className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-muted-foreground" htmlFor="auth-password">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={mode === "register" ? 8 : 4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "Minimum 8 characters" : "Enter password"}
                className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            <PillButton type="submit" disabled={loading} className="w-full justify-center py-2.5">
              {mode === "login" ? <KeyRound className="size-4" /> : <UserPlus className="size-4" />}
              {loading
                ? "Verifying Session…"
                : mode === "login"
                  ? "Sign In to Control Tower"
                  : "Register & Sign In"}
            </PillButton>
          </form>
        </div>

        {/* Right Quick-Test RBAC Demo Panel */}
        <div className="flex flex-col justify-between rounded-3xl border bg-card/85 p-6 shadow-sm backdrop-blur lg:col-span-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <ShieldCheck className="size-4 text-primary" />
              1-Click RBAC Role Sign-In
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Test strict backend authorization across all four RBAC personas (password:{" "}
              <code className="mono rounded bg-secondary px-1.5 py-0.5 text-[11px]">AgentProof!2026</code>).
            </p>

            <div className="mt-4 space-y-2.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin(acc.email)}
                  className="flex w-full flex-col gap-1 rounded-2xl border bg-background/70 p-3 text-left transition-colors hover:border-primary/40 hover:bg-secondary/50 cursor-pointer disabled:opacity-50"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">{acc.name}</span>
                    <StatusBadge status={acc.role === "auditor" ? "pending" : "active"} />
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="mono text-muted-foreground">{acc.email}</span>
                    <span className="font-semibold uppercase tracking-wider text-primary">{acc.role}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{acc.scope}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 rounded-2xl border bg-secondary/45 p-3 text-[11px] text-muted-foreground">
            Every login, registration, logout, and RBAC permission check is recorded to the tamper-evident
            SHA-256 governance audit ledger.
          </div>
        </div>
      </div>
    </div>
  );
}
