# AgentProof REST API Reference

Base URL: `http://localhost:4000/api/v1`

Authentication & Context Headers:
- `Authorization: Bearer <token>` (obtained from `POST /api/v1/auth/login` or `POST /api/v1/auth/register`)
- `x-workspace-id`: Optional active workspace override (`ws_core_ops`, `ws_sandbox`)

## Authentication Endpoints

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | Public | Verify email + scrypt password and issue 24h Bearer session token |
| `POST` | `/api/v1/auth/register` | Public | Register a new workspace operator account and issue session token |
| `POST` | `/api/v1/auth/logout` | Public | Revoke current Bearer session token |
| `GET` | `/api/v1/auth/me` | Authenticated | Return active operator profile and RBAC capabilities |

## Endpoints

| Method | Path | Capability | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Health check & active runtime mode (`simulator` vs `openai_compat`) |
| `GET` | `/api/v1/overview` | `agents.view` | Control Tower KPIs, agent health list, activity feed, chart series |
| `GET` | `/api/v1/agents` | `agents.view` | List workspace agents |
| `GET` | `/api/v1/agents/:agentId` | `agents.view` | Agent details, version history, recent steps |
| `POST` | `/api/v1/agents` | `agents.manage` | Register a new autonomous agent |
| `POST` | `/api/v1/agents/:agentId/lifecycle` | `agents.manage` | Control agent state (`start`, `pause`, `stop`, `restart`) |
| `POST` | `/api/v1/agents/:agentId/versions` | `agents.manage` | Deploy new agent version & model config |
| `GET` | `/api/v1/workflows` | `workflows.view` | List workflow definitions and execution history |
| `POST` | `/api/v1/workflows` | `workflows.execute` | Create sequential, parallel, or hybrid multi-agent workflow |
| `POST` | `/api/v1/workflows/:workflowId/execute` | `workflows.execute` | Execute workflow through governance & observability pipeline |
| `GET` | `/api/v1/workflow-runs/:runId` | `workflows.view` | Get run details, steps, and A2A messages |
| `POST` | `/api/v1/workflow-runs/:runId/retry` | `workflows.execute` | Retry failed/blocked steps in a workflow run |
| `GET` | `/api/v1/observability` | `observability.view` | Distributed traces, span waterfalls, filtered logs, latency data |
| `GET` | `/api/v1/governance` | `governance.view` | Policies, alerts, audit logs, chain status, RBAC matrix |
| `POST` | `/api/v1/governance/policies` | `governance.manage` | Create deterministic governance policy |
| `PATCH` | `/api/v1/governance/policies/:policyId` | `governance.manage` | Enable or disable policy |
| `POST` | `/api/v1/governance/alerts/:alertId/resolve` | `governance.manage` | Resolve policy alert |
| `GET` | `/api/v1/governance/audit/verify` | `governance.view` | Recompute & verify sequential SHA-256 audit hash chain |
| `GET` | `/api/v1/approvals` | `approvals.view` | List HITL approval requests (`?status=pending\|approved\|rejected\|all`) |
| `POST` | `/api/v1/approvals/:approvalId/decide` | `approvals.decide` | Approve (resuming paused workflow) or reject action |
| `GET` | `/api/v1/analytics` | `analytics.view` | Agent comparison, success rates, model costs, failure breakdown |
| `GET` | `/api/v1/workspaces` | Authenticated | List available workspaces |
| `GET` | `/api/v1/settings` | `settings.view` | Workspace config, provider status, and operator roster |
| `PATCH` | `/api/v1/settings` | `settings.manage` | Update workspace, provider mode, retention, and notifications |
| `POST` | `/api/v1/settings/users` | `settings.manage` | Add workspace operator |
| `PATCH` | `/api/v1/settings/users/:userId` | `settings.manage` | Update operator RBAC role |
