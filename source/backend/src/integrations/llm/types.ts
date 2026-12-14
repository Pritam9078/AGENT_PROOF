export type RuntimeProviderMode = "simulator" | "groq" | "openai_compat";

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
  runtimeMode: RuntimeProviderMode;
  summary: string;
  structuredResult: Record<string, unknown>;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  latencyMs: number;
}

export interface ModelProvider {
  readonly mode: RuntimeProviderMode;
  executeTask(input: AgentTaskInput): Promise<AgentTaskOutput>;
}
