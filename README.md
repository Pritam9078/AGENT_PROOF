# AgentProof — Agent Control Tower

> **Unified Multi-Agent Orchestration, Observability, and Governance Platform**

AgentProof is an enterprise AI infrastructure control tower for registering, orchestrating, observing, evaluating, and governing autonomous AI agents from a unified dashboard.

---

## Core Capabilities

- **Overview Dashboard**: Live KPIs across registered/active agents, running workflows, failed executions, pending approvals, latency, token usage, and estimated cost, paired with Recharts analytics and live activity stream.
- **Agent Management**: Agent directory, registration modal, capabilities & tool allowlists, model bindings, version deployment history, and Start/Pause/Stop/Restart lifecycle controls.
- **Workflow Orchestration**: Sequential, parallel, and hybrid multi-agent DAG workflows, agent-to-agent (A2A) communication traces, live run execution, and one-click retry for failed steps.
- **Observability Center**: Distributed trace explorer, span waterfall timelines, token & latency telemetry charts, and filterable execution logs.
- **Governance Center**: Deterministic policy engine (`tool_restriction`, `hitl_gate`, `budget_cap`), policy violation alerts, RBAC capability matrix, and sequential **SHA-256 hash-chained audit logs** with one-click integrity verification.
- **Human-in-the-Loop (HITL) Approvals**: Escalation queue for sensitive agent actions with reviewer notes; approving automatically resumes paused multi-agent workflows.
- **Analytics & Reports**: Agent performance comparison, workflow success rate, model token distribution, and failure breakdown.
- **Settings**: Workspace config, Runtime Provider switch (clearly separated **Deterministic Simulator** vs. **OpenAI-Compatible Live Provider**), RBAC users/roles, and notification preferences.

---

## Architecture Overview

See [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) and [docs/API.md](./docs/API.md).

```text
AgentProof/
├── .env.example
├── README.md
├── SYSTEM_ARCHITECTURE.md
├── AgentProof_Presentation.pptx
├── docs/API.md
├── scripts/dev.sh
└── source/
    ├── backend/     # Fastify 5 + TypeScript + Zod + SQLite (node:sqlite) + Vitest
    └── frontend/    # React 19 + Vite + Tailwind CSS v4 + Recharts
```

---

## Prerequisites & Quickstart

- **Node.js**: `>= 22.5` (uses built-in `node:sqlite` — zero native C++ compilation required)

### 1. Start Backend API (`:4000`)

```bash
cd source/backend
cp .env.example .env
npm install
npm run typecheck
npm test
npm run dev
```

On first boot, `server.ts` automatically applies database migrations (`001_schema.sql`) and seeds sample agents, workflows, traces, policies, HITL approvals, and RBAC operator accounts (demo login password: `AgentProof!2026`).

### Demo RBAC Operator Accounts
- **Admin:** `pritam@agentproof.dev` / `AgentProof!2026`
- **Operator:** `elena@agentproof.dev` / `AgentProof!2026`
- **Approver:** `marcus@agentproof.dev` / `AgentProof!2026`
- **Auditor (Read-only):** `sora@agentproof.dev` / `AgentProof!2026`

### 2. Start Frontend Control Tower (`:5173`)

```bash
cd source/frontend
npm install
npm run build
npm run dev
```

Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests directly to `http://127.0.0.1:4000`.

### 3. One-Command Dev Launcher

```bash
./scripts/dev.sh
```

---

## Deploying to Production (Render + Vercel)

### Backend on Render (`source/backend`)
- Included [render.yaml](./render.yaml) Blueprint and [Dockerfile](./source/backend/Dockerfile)
- **Root Directory:** `source/backend`
- **Build Command:** `npm ci && npm run build`
- **Start Command:** `node dist/server.js`
- **Health Check:** `/api/health`
- **Recommended Env Vars:**
  - `NODE_ENV=production`
  - **Persistent Database (Supabase PostgreSQL):** Set `DATABASE_URL` to your Supabase connection string (Session or Transaction Pooler URI). If `DATABASE_URL` is omitted, it falls back automatically to `DATABASE_PATH=/tmp/agentproof.db` (SQLite).
  - **Live Groq AI:** Set `LLM_PROVIDER=groq` and `GROQ_API_KEY=gsk_...` (routes to `openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b` via Groq Cloud). Leave blank to run in `simulator` mode.
- Dynamic `*.vercel.app` origins are permitted by CORS out of the box.

### Frontend on Vercel (`source/frontend`)
- **Root Directory:** `source/frontend`
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variable:** `VITE_API_BASE_URL=https://<your-render-backend>.onrender.com` (or configure `/api/(.*)` destination in [vercel.json](./source/frontend/vercel.json))

