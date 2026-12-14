import type { AgentTaskInput, AgentTaskOutput, ModelProvider, RuntimeProviderMode } from "./types.js";

const GROQ_MODEL_ALIASES: Record<string, string> = {
  "gpt-4o-mini": "llama-3.1-8b-instant",
  "gemini-2.5-flash": "llama-3.1-8b-instant",
  "gpt-4o": "llama-3.3-70b-versatile",
  "claude-3-5-sonnet": "llama-3.3-70b-versatile",
  "llama-3.3-70b": "llama-3.3-70b-versatile",
};

export function resolveModelForEndpoint(modelName: string, baseUrl: string, mode: "groq" | "openai_compat"): string {
  if (mode === "groq" || baseUrl.includes("groq.com")) {
    return GROQ_MODEL_ALIASES[modelName] ?? modelName;
  }
  return modelName;
}

export class OpenAICompatProvider implements ModelProvider {
  readonly mode: RuntimeProviderMode;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, baseUrl: string, mode: "groq" | "openai_compat" = "openai_compat") {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.mode = mode;
  }

  async executeTask(input: AgentTaskInput): Promise<AgentTaskOutput> {
    if (!this.apiKey) {
      throw new Error(`Live provider (${this.mode}) selected but API key is not configured.`);
    }
    const targetModel = resolveModelForEndpoint(input.modelName, this.baseUrl, this.mode === "groq" ? "groq" : "openai_compat");
    const start = Date.now();
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: targetModel,
        messages: [
          {
            role: "system",
            content: `You are ${input.agentName} (${input.roleTitle}) operating inside AgentProof Control Tower. Return a concise, factual operational summary for tool "${input.toolName}".`,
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
      throw new Error(`Provider (${this.mode}) HTTP ${res.status}: ${txt.slice(0, 180)}`);
    }

    const data: any = await res.json();
    const latencyMs = Date.now() - start;
    const tokensIn = Number(data?.usage?.prompt_tokens ?? 300);
    const tokensOut = Number(data?.usage?.completion_tokens ?? 150);
    const content = String(data?.choices?.[0]?.message?.content ?? "Completed task.");
    const costUsd = Number((((tokensIn + tokensOut) / 1000) * 0.00025).toFixed(5));

    return {
      runtimeMode: this.mode,
      summary: content.slice(0, 260),
      structuredResult: {
        simulated: false,
        provider: this.mode,
        requestedModel: input.modelName,
        resolvedModel: targetModel,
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
