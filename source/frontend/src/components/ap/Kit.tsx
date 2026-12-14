import type { ReactNode } from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Severity } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function AgentProofMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="AgentProof mark">
      <defs>
        <linearGradient id="ap-mark-gm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#CFE0FB" />
          <stop offset="0.5" stopColor="#8DA6F4" />
          <stop offset="1" stopColor="#A99AF6" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="16" fill="#0F1115" />
      <path
        d="M32 16L19 45M32 16L45 45"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M23.5 34.5L29.5 40L41.5 29.5"
        fill="none"
        stroke="url(#ap-mark-gm)"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="16" r="4.4" fill="url(#ap-mark-gm)" />
      <circle cx="19" cy="45" r="3.4" fill="#FFFFFF" />
      <circle cx="45" cy="45" r="3.4" fill="#FFFFFF" />
    </svg>
  );
}

export function BrandLogo({ onClick }: { onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group flex shrink-0 items-center gap-2.5 text-left cursor-pointer">
      <AgentProofMark className="size-7 shrink-0 transition-transform group-hover:scale-105" />
      <div className="min-w-0">
        <span className="block whitespace-nowrap font-display text-base font-medium leading-none tracking-tight text-foreground sm:text-lg">
          AgentProof
        </span>
        <span className="mt-0.5 block whitespace-nowrap text-[9.5px] font-medium uppercase tracking-wider text-muted-foreground sm:text-[10px]">
          Control Tower
        </span>
      </div>
    </button>
  );
}

const severityStyles: Record<Severity, string> = {
  critical:
    "bg-[color-mix(in_oklab,var(--risk-critical)_12%,transparent)] text-[var(--risk-critical)] border-[color-mix(in_oklab,var(--risk-critical)_25%,transparent)]",
  high: "bg-[color-mix(in_oklab,var(--risk-high)_12%,transparent)] text-[var(--risk-high)] border-[color-mix(in_oklab,var(--risk-high)_25%,transparent)]",
  medium:
    "bg-[color-mix(in_oklab,var(--risk-medium)_12%,transparent)] text-[var(--risk-medium)] border-[color-mix(in_oklab,var(--risk-medium)_25%,transparent)]",
  low: "bg-[color-mix(in_oklab,var(--risk-low)_12%,transparent)] text-[var(--risk-low)] border-[color-mix(in_oklab,var(--risk-low)_25%,transparent)]",
  info: "bg-muted text-muted-foreground border-border",
};

export function SeverityBadge({ severity, label }: { severity: Severity; label?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize",
        severityStyles[severity] ?? severityStyles.info,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {label ?? severity}
    </span>
  );
}

const statusTone: Record<string, "ok" | "warn" | "bad" | "muted" | "info"> = {
  active: "ok",
  healthy: "ok",
  completed: "ok",
  approved: "ok",
  ok: "ok",
  allow: "ok",
  resolved: "ok",
  running: "info",
  pending: "info",
  awaiting_approval: "warn",
  paused: "warn",
  degraded: "warn",
  warn: "warn",
  open: "warn",
  failed: "bad",
  blocked: "bad",
  rejected: "bad",
  error: "bad",
  deny: "bad",
  stopped: "muted",
  offline: "muted",
  cancelled: "muted",
};

function toneClass(tone: string) {
  switch (tone) {
    case "ok":
      return "bg-[color-mix(in_oklab,var(--risk-ok)_12%,transparent)] text-[var(--risk-ok)] border-[color-mix(in_oklab,var(--risk-ok)_25%,transparent)]";
    case "warn":
      return severityStyles.medium;
    case "bad":
      return severityStyles.critical;
    case "info":
      return "bg-[color-mix(in_oklab,var(--risk-low)_10%,transparent)] text-[var(--risk-low)] border-[color-mix(in_oklab,var(--risk-low)_22%,transparent)]";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

export function StatusBadge({ status }: { status: string }) {
  const tone = statusTone[status] ?? "muted";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize whitespace-nowrap",
        toneClass(tone),
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function PillButton({
  children,
  variant = "primary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md";
}) {
  const vClass =
    variant === "primary"
      ? "bg-primary text-primary-foreground hover:opacity-90"
      : variant === "danger"
        ? "bg-[var(--risk-critical)] text-white hover:opacity-90"
        : variant === "ghost"
          ? "text-muted-foreground hover:bg-secondary hover:text-foreground"
          : "border bg-card text-foreground hover:bg-secondary";
  const sClass = size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-4 text-sm";
  return (
    <button
      type="button"
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-all disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
        vClass,
        sClass,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-medium tracking-tight text-foreground sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionHeading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div className="min-w-0">
        <h2 className="font-display text-lg font-medium tracking-tight text-foreground">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: "bad" | "warn" | "ok";
}) {
  return (
    <div className="min-w-0 rounded-2xl border bg-card p-3.5 shadow-xs transition-shadow hover:shadow-sm sm:p-4">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-1 font-display text-2xl font-medium tracking-tight",
          tone === "bad" && "text-[var(--risk-critical)]",
          tone === "warn" && "text-[var(--risk-medium)]",
          tone === "ok" && "text-[var(--risk-ok)]",
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function FilterBar({
  search,
  onSearch,
  placeholder,
  children,
}: {
  search?: string;
  onSearch?: (v: string) => void;
  placeholder?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {onSearch && (
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={placeholder ?? "Search…"}
          className="h-9 w-full min-w-0 rounded-full border bg-card px-4 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring sm:max-w-xs"
        />
      )}
      {children}
    </div>
  );
}

export function LoadingState({ label = "Loading control tower data…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 rounded-3xl border bg-card px-6 py-12 text-sm text-muted-foreground">
      <span className="size-4 animate-spin rounded-full border-2 border-border border-t-foreground" />
      {label}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed bg-card px-6 py-12 text-center">
      <h3 className="font-display text-base font-medium text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  retry,
}: {
  title: string;
  description: string;
  retry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center rounded-3xl border bg-card px-6 py-12 text-center">
      <SeverityBadge severity="high" label="Error" />
      <h3 className="mt-3 font-display text-base font-medium text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      {retry && (
        <PillButton variant="outline" className="mt-4" onClick={retry}>
          Try again
        </PillButton>
      )}
    </div>
  );
}

export function fmtTime(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
