import type { AgentTaskInput, AgentTaskOutput, ModelProvider } from "./types.js";

export class OpenAICompatProvider implements ModelProvider {
  readonly mode = "openai_compat" as const;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, baseUrl: string) {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async executeTask(input: AgentTaskInput): Promise<AgentTaskOutput> {
    if (!this.apiKey) {
      throw new Error("Live provider selected but LLM_API_KEY is not configured.");
    }
    const start = Date.now();
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: input.modelName,
        messages: [
          {
            role: "system",
            content: `You are ${input.agentName} (${input.roleTitle}) operating inside AgentProof Control Tower. Return a concise operational summary for tool "${input.toolName}".`,
          },
          {
            role: "user",
            content: `Task: ${input.taskTitle}\nContext: ${input.contextSummary}`,
          },
        ],
        max_tokens: 300,
      }),
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Provider HTTP ${res.status}: ${txt.slice(0, 180)}`);
    }

    const data: any = await res.json();
    const latencyMs = Date.now() - start;
    const tokensIn = Number(data?.usage?.prompt_tokens ?? 300);
    const tokensOut = Number(data?.usage?.completion_tokens ?? 150);
    const content = String(data?.choices?.[0]?.message?.content ?? "Completed task.");
    const costUsd = Number((((tokensIn + tokensOut) / 1000) * 0.0005).toFixed(5));

    return {
      runtimeMode: "openai_compat",
      summary: content.slice(0, 260),
      structuredResult: {
        simulated: false,
        provider: "openai_compat",
        model: input.modelName,
        tool: input.toolName,
        response: content,
      },
      tokensIn,
      tokensOut,
      costUsd,
      latencyMs,
    };
  }
}
