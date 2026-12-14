import { BrandLogo } from "@/components/ap/Kit";
import type { NavKey } from "@/layouts/ControlTowerLayout";

interface FooterProps {
  variant?: "full" | "compact";
  isAuthenticated?: boolean;
  isAdmin?: boolean;
  onNavigateModule?: (key: NavKey) => void;
  onEnterHome?: () => void;
  onEnterLogin?: () => void;
}

export function Footer({
  variant = "full",
  isAuthenticated = false,
  isAdmin = false,
  onNavigateModule,
  onEnterHome,
  onEnterLogin,
}: FooterProps) {
  const handleModuleClick = (key: NavKey) => {
    if (onNavigateModule) {
      onNavigateModule(key);
    } else if (onEnterLogin) {
      onEnterLogin();
    }
  };

  if (variant === "compact") {
    return (
      <footer className="relative z-10 mt-10 border-t bg-card/55 pb-20 backdrop-blur lg:pb-0">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-4 py-5 text-xs text-muted-foreground sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display font-semibold text-foreground">AgentProof</span>
            <span>Agent Control Tower · Unified Multi-Agent Orchestration, Observability &amp; Governance</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => handleModuleClick("overview")} className="hover:text-foreground cursor-pointer">
              Overview
            </button>
            <button type="button" onClick={() => handleModuleClick("agents")} className="hover:text-foreground cursor-pointer">
              Agents
            </button>
            <button type="button" onClick={() => handleModuleClick("workflows")} className="hover:text-foreground cursor-pointer">
              Workflows
            </button>
            <button type="button" onClick={() => handleModuleClick("governance")} className="hover:text-foreground cursor-pointer">
              Governance &amp; PQC
            </button>
            <button type="button" onClick={() => handleModuleClick("observability")} className="hover:text-foreground cursor-pointer">
              Observability
            </button>
            <a
              href="https://github.com/Pritam9078/AGENT_PROOF"
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="relative z-10 border-t bg-card/60 backdrop-blur">
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 md:grid-cols-4">
          {/* Brand Column */}
          <div className="col-span-1 sm:col-span-2 md:col-span-1">
            <BrandLogo onClick={onEnterHome} />
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-muted-foreground">
              Verify before agents act. Never blindly execute. Unified multi-agent orchestration, real-time
              observability, deterministic HITL governance, and NIST post-quantum ledger attestation.
            </p>
            <div className="mt-4 flex flex-wrap gap-1.5 text-[10px] font-medium text-muted-foreground">
              <span className="rounded-full border bg-secondary/50 px-2.5 py-0.5">SHA-256 + NIST PQC</span>
              <span className="rounded-full border bg-secondary/50 px-2.5 py-0.5">Zero-Trust RBAC</span>
            </div>
          </div>

          {/* Platform Modules Column */}
          <div className="col-span-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Control Tower</h3>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>
                <button type="button" onClick={() => handleModuleClick("overview")} className="hover:text-foreground cursor-pointer">
                  Overview Dashboard
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleModuleClick("agents")} className="hover:text-foreground cursor-pointer">
                  Agents &amp; Live Sandbox
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleModuleClick("workflows")} className="hover:text-foreground cursor-pointer">
                  Workflow Orchestration (SSE)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleModuleClick("evals")} className="hover:text-foreground cursor-pointer">
                  AgentProof Evals (A/B)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleModuleClick("analytics")} className="hover:text-foreground cursor-pointer">
                  Analytics &amp; Reports
                </button>
              </li>
            </ul>
          </div>

          {/* Governance & Safety Column */}
          <div className="col-span-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Safety &amp; Administration
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>
                <button type="button" onClick={() => handleModuleClick("observability")} className="hover:text-foreground cursor-pointer">
                  Observability &amp; Traces
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleModuleClick("governance")} className="hover:text-foreground cursor-pointer">
                  Governance &amp; PQC Ledger
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleModuleClick("approvals")} className="hover:text-foreground cursor-pointer">
                  Human-in-the-Loop Approvals
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleModuleClick("settings")} className="hover:text-foreground cursor-pointer">
                  Settings &amp; Provider Config
                </button>
              </li>
              {(isAdmin || !isAuthenticated) && (
                <li>
                  <button
                    type="button"
                    onClick={() => handleModuleClick(isAdmin ? "admin" : "overview")}
                    className="hover:text-foreground cursor-pointer"
                  >
                    Admin Panel
                  </button>
                </li>
              )}
            </ul>
          </div>

          {/* Architecture & Resources Column */}
          <div className="col-span-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Architecture &amp; Docs
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>
                <a href="#guardrail-demo" className="hover:text-foreground">
                  Live Pre-Execution Guardrail
                </a>
              </li>
              <li>
                <a href="#pipeline" className="hover:text-foreground">
                  5-Stage Verification Pipeline
                </a>
              </li>
              <li>
                <a href="#capabilities" className="hover:text-foreground">
                  9 Platform Modules
                </a>
              </li>
              <li>
                <a href="#security" className="hover:text-foreground">
                  Post-Quantum Specs (FIPS 202/203/204)
                </a>
              </li>
              <li>
                <a
                  href="https://github.com/Pritam9078/AGENT_PROOF"
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-foreground"
                >
                  Source Repository (GitHub)
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col justify-between gap-3 border-t pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p className="max-w-2xl">
            AgentProof enforces deterministic policy gates, RBAC workspace isolation, and SHA-256 + NIST PQC ledger
            attestation cleanly across live Groq Cloud and offline simulation runtimes.
          </p>
          <p className="shrink-0">© 2026 AgentProof Control Tower · Pritam Das</p>
        </div>
      </div>
    </footer>
  );
}
