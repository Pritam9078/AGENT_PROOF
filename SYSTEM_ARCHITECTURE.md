# AgentProof — System Architecture

AgentProof separates presentation, API transport, deterministic governance, multi-agent workflow orchestration, telemetry collection, and persistence into independent modules.

## 1. High-Level Architecture

```mermaid
flowchart LR
    subgraph FE ["Control Tower Frontend (React 19 + Tailwind v4 + Recharts)"]
        OV["Overview"]
        AG["Agent Directory"]
        WF["Workflow Orchestrator"]
        OB["Observability"]
        GV["Governance & Audit"]
        AP["HITL Approvals"]
    end

    subgraph BE ["Fastify 5 API & Core Engines (Node 22 + TypeScript + Zod)"]
        MW["RBAC & Context Guard"]
        ORCH["Workflow Engine (Seq / Parallel)"]
        POL["Deterministic Policy Engine"]
        TEL["Observability Telemetry"]
        AUD["SHA-256 Audit Hash Chain"]
    end

    subgraph INT ["Model Runtime Layer"]
        SIM["Deterministic Simulator"]
        LIVE["OpenAI-Compat Provider (Optional)"]
    end

    subgraph DB ["Persistence Layer"]
        SQL[("SQLite (node:sqlite WAL)")]
    end

    FE -->|"/api/v1/*"| MW
    MW --> ORCH
    MW --> POL
    ORCH --> POL
    POL -->|"ALLOW"| INT
    POL -->|"REQUIRE_APPROVAL"| AP
    POL -->|"DENY"| AUD
    ORCH --> TEL
    ORCH --> AUD
    TEL --> SQL
    AUD --> SQL
    ORCH --> SQL
```

## 2. Deterministic Governance & HITL Flow

1. A workflow step specifies `{ agentId, taskTitle, toolName, executionGroup }`.
2. Before invoking any model provider, `workflowEngine.ts` calls `evaluateExecutionPolicy()` (`src/governance/policyEngine.ts`):
   - **Gate 1**: Agent lifecycle status must be `active`.
   - **Gate 2**: `toolName` must exist in the agent's explicit tool allowlist.
   - **Gate 3**: Estimated tokens and cost must remain within agent caps.
   - **Gate 4**: Workspace `tool_restriction` rules deny blocked tools immediately.
   - **Gate 5**: Workspace `budget_cap` and `hitl_gate` rules pause execution (`awaiting_approval`) and create a review ticket in `approvals`.
3. When a human operator approves the request via `/api/v1/approvals/:id/decide`, `approvalService.ts` appends a signed audit record and invokes `resumeWorkflowAfterApproval()`, seamlessly completing downstream steps.

## 3. Tamper-Evident Audit Chain

Every governance, lifecycle, workflow, and approval action appends a sequential record to `audit_logs` where:

`event_hash = SHA256(prev_hash + "|" + canonicalJson(event))`

`GET /api/v1/governance/audit/verify` recomputes every sequential link from genesis (`0x00...00`) to detect any out-of-band modification.
