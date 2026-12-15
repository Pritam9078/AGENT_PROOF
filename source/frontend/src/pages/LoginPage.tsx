import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck, UserPlus } from "lucide-react";
import { BrandLogo, PillButton } from "@/components/ap/Kit";
import { apiHealth, authApi, type AuthResponse } from "@/services/api";
import { toast } from "sonner";

const SECURITY_PILLARS = [
  {
    title: "Scrypt + Timing-Safe Credentials",
    detail: "Per-user 16-byte random salt with 64-byte scrypt hashes and SHA-256 bearer session tokens.",
  },
  {
    title: "Zero-Trust RBAC & Tenant Isolation",
    detail: "Every workspace API verifies active membership and enforces Admin, Operator, Approver, or Auditor scopes.",
  },
  {
    title: "Pre-Execution Prompt Guardrails",
    detail: "Prompt injection, secret exposure, and PII are intercepted synchronously before touching LLM providers.",
  },
  {
    title: "SHA-256 Tamper-Evident Audit Chain",
    detail: "All logins, policy changes, approvals, and workflow steps append sequentially to the verifiable audit ledger.",
  },
];

export function LoginPage({
  initialMode = "login",
  onAuthenticated,
  onBackHome,
  canGoForward = false,
  onForward,
}: {
  initialMode?: "login" | "register";
  onAuthenticated: (auth: AuthResponse) => void;
  onBackHome?: () => void;
  canGoForward?: boolean;
  onForward?: () => void;
}) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  useEffect(() => {
    setMode(initialMode);
    setError(null);
  }, [initialMode]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slowWait, setSlowWait] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiHealth().catch(() => {});
    void import("@/layouts/ControlTowerLayout");
    void import("@/pages/OverviewPage");
  }, []);

  useEffect(() => {
    if (!loading) {
      setSlowWait(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowWait(true), 3000);
    return () => window.clearTimeout(timer);
  }, [loading]);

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

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="aurora-glow h-96" />

      <div className="relative z-10 grid w-full max-w-4xl gap-6 lg:grid-cols-12">
        {/* Left Auth Card */}
        <div className="min-w-0 rounded-3xl border bg-card/90 p-5 shadow-sm backdrop-blur sm:p-7 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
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
              {canGoForward && (
                <button
                  type="button"
                  onClick={onForward}
                  title="Go forward"
                  aria-label="Go forward"
                  className="grid size-7 place-items-center rounded-full border text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <ArrowRight className="size-3.5" />
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3 py-1 text-xs font-medium text-foreground">
                <Lock className="size-3.5 text-primary" />
                Zero-Trust Auth
              </span>
            </div>
          </div>

          <h1 className="mt-6 font-display text-2xl font-medium tracking-tight text-foreground">
            {mode === "login" ? "Sign in to Control Tower" : "Create Operator Account"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "login"
              ? "Enter your workspace email and password to start an authenticated RBAC session."
              : "Register a new operator in Core AI Operations (defaults strictly to least-privilege Operator role)."}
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
                  autoComplete="name"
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
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-muted-foreground" htmlFor="auth-password">
                Password
              </label>
              <div className="relative mt-1">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  minLength={mode === "register" ? 8 : 4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "Minimum 8 characters" : "Enter your password"}
                  className="h-10 w-full rounded-xl border bg-background pl-3 pr-10 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <PillButton type="submit" disabled={loading} className="w-full justify-center py-2.5">
              {mode === "login" ? <KeyRound className="size-4" /> : <UserPlus className="size-4" />}
              {loading
                ? slowWait
                  ? "Waking Backend Server… Almost Ready"
                  : "Verifying Credentials…"
                : mode === "login"
                  ? "Sign In to Control Tower"
                  : "Create Account & Sign In"}
            </PillButton>
          </form>
        </div>

        {/* Right Enterprise Security Posture Card (zero hardcoded credentials) */}
        <div className="flex flex-col justify-between rounded-3xl border bg-card/85 p-6 shadow-sm backdrop-blur lg:col-span-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <ShieldCheck className="size-4 text-primary" />
              Enterprise Access Controls
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              AgentProof enforces strict server-side identity and workspace isolation before allowing any control-plane
              action.
            </p>

            <div className="mt-4 space-y-2.5">
              {SECURITY_PILLARS.map((item) => (
                <div key={item.title} className="rounded-2xl border bg-background/70 p-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                    <CheckCircle2 className="size-3.5 shrink-0 text-[var(--risk-ok)]" />
                    {item.title}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 rounded-2xl border bg-secondary/45 p-3 text-[11px] text-muted-foreground">
            Need elevated permissions (Approver or Admin)? Ask your workspace administrator to promote your account or
            sign in with provisioned enterprise credentials.
          </div>
        </div>
      </div>
    </div>
  );
}
