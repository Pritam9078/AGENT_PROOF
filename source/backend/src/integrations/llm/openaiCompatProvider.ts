import type { AgentTaskInput, AgentTaskOutput, ModelProvider, RuntimeProviderMode } from "./types.js";

const GROQ_MODEL_ALIASES: Record<string, string> = {
  "gpt-4o-mini": "openai/gpt-oss-20b",
  "gemini-2.5-flash": "openai/gpt-oss-20b",
  "llama-3.1-8b-instant": "openai/gpt-oss-20b",
  "gpt-4o": "openai/gpt-oss-120b",
  "claude-3-5-sonnet": "openai/gpt-oss-120b",
  "llama-3.3-70b": "openai/gpt-oss-120b",
  "llama-3.3-70b-versatile": "openai/gpt-oss-120b",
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
    const targetModel = resolveModelForEndpoint(
      input.modelName,
      this.baseUrl,
      this.mode === "groq" ? "groq" : "openai_compat",
    );
    const start = Date.now();
    const buildPayload = (strictPlainText = false) => ({
      model: targetModel,
      messages: [
        {
          role: "system",
          content: strictPlainText
            ? `You are ${input.agentName} (${input.roleTitle}) inside AgentProof Control Tower. Output plain English prose ONLY (1-2 concise sentences). Never call functions, emit tool invocations, or output XML/JSON tags.`
            : `You are ${input.agentName} (${input.roleTitle}) operating inside AgentProof Control Tower. Summarize in 1-2 crisp plain-English sentences the verified outcome for operation "${input.toolName}". Respond with plain text only — do NOT invoke tools or function calls.`,
        },
        {
          role: "user",
          content: `Task: ${input.taskTitle}\nContext: ${input.contextSummary}`,
        },
      ],
      max_tokens: 800,
    });

    const callChat = (strictPlainText: boolean) =>
      fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(buildPayload(strictPlainText)),
      });

    let res = await callChat(false);
    if (res.status === 400) {
      const errTxt = await res.clone().text();
      if (errTxt.includes("tool_use_failed") || errTxt.includes("Tool choice is none")) {
        res = await callChat(true);
      }
    }

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Provider (${this.mode}) HTTP ${res.status}: ${txt.slice(0, 180)}`);
    }

    const data: any = await res.json();
    const latencyMs = Date.now() - start;
    const tokensIn = Number(data?.usage?.prompt_tokens ?? 300);
    const tokensOut = Number(data?.usage?.completion_tokens ?? 150);
    const msg = data?.choices?.[0]?.message;
    const rawContent = String(msg?.content || msg?.reasoning || "Completed task.").trim();
    const costUsd = Number((((tokensIn + tokensOut) / 1000) * 0.00025).toFixed(5));

    return {
      runtimeMode: this.mode,
      summary: rawContent.slice(0, 260),
      structuredResult: {
        simulated: false,
        provider: this.mode,
        requestedModel: input.modelName,
        resolvedModel: targetModel,
        tool: input.toolName,
        response: rawContent,
      },
      tokensIn,
      tokensOut,
      costUsd,
      latencyMs,
    };
  }
}
