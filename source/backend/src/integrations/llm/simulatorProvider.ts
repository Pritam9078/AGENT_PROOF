import type { AgentTaskInput, AgentTaskOutput, ModelProvider } from "./types.js";

const MODEL_PRICING_PER_1K: Record<string, number> = {
  "gpt-4o-mini": 0.0004,
  "gpt-4o": 0.005,
  "claude-3-5-sonnet": 0.0045,
  "llama-3.3-70b": 0.0008,
  "gemini-2.5-flash": 0.0003,
};

/**
 * Clearly marked deterministic simulation provider used when no live LLM API key
 * is configured. Produces reproducible token/latency/cost metrics without calling
 * external paid endpoints.
 */
export class SimulatorProvider implements ModelProvider {
  readonly mode = "simulator" as const;

  async executeTask(input: AgentTaskInput): Promise<AgentTaskOutput> {
    if (input.forceSimulateFailure) {
      throw new Error(`Simulated tool timeout in "${input.toolName}" on ${input.agentName}`);
    }

    // Deterministic pseudo-metrics seeded by input length so runs feel realistic & repeatable
    const seed = input.taskTitle.length * 17 + input.contextSummary.length * 7 + input.agentName.length * 13;
    const tokensIn = 420 + (seed % 680);
    const tokensOut = 210 + ((seed * 3) % 490);
    const rate = MODEL_PRICING_PER_1K[input.modelName] ?? 0.0006;
    const costUsd = Number((((tokensIn + tokensOut) / 1000) * rate).toFixed(5));
    const latencyMs = 240 + (seed % 620);

    return {
      runtimeMode: "simulator",
      summary: `[Simulated ${input.modelName}] ${input.agentName} completed "${input.taskTitle}" using ${input.toolName}.`,
      structuredResult: {
        simulated: true,
        provider: input.modelProvider,
        model: input.modelName,
        tool: input.toolName,
        findings: `Verified context (${input.contextSummary.slice(0, 72) || "workflow payload"}) and emitted structured handoff.`,
        confidence: 0.94,
      },
      tokensIn,
      tokensOut,
      costUsd,
      latencyMs,
    };
  }
}
