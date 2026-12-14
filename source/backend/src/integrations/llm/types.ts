export interface AgentTaskInput {
  agentName: string;
  roleTitle: string;
  modelProvider: string;
  modelName: string;
  taskTitle: string;
  toolName: string;
  contextSummary: string;
  forceSimulateFailure?: boolean;
}

export interface AgentTaskOutput {
  runtimeMode: "simulator" | "openai_compat";
  summary: string;
  structuredResult: Record<string, unknown>;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  latencyMs: number;
}

export interface ModelProvider {
  readonly mode: "simulator" | "openai_compat";
  executeTask(input: AgentTaskInput): Promise<AgentTaskOutput>;
}
