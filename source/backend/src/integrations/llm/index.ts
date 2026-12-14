import { effectiveProviderMode, env } from "../../config/env.js";
import { SimulatorProvider } from "./simulatorProvider.js";
import { OpenAICompatProvider } from "./openaiCompatProvider.js";
import type { ModelProvider } from "./types.js";

export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

export function resolveModelProvider(overrideMode?: string, overrideEndpoint?: string): ModelProvider {
  const mode = overrideMode ?? effectiveProviderMode();
  if (mode === "groq") {
    const key = env.GROQ_API_KEY || env.LLM_API_KEY;
    if (key) {
      const url = overrideEndpoint && overrideEndpoint.includes("groq.com") ? overrideEndpoint : GROQ_BASE_URL;
      return new OpenAICompatProvider(key, url, "groq");
    }
  }
  if (mode === "openai_compat") {
    const key = env.LLM_API_KEY || env.GROQ_API_KEY;
    if (key) {
      const url = overrideEndpoint || env.LLM_BASE_URL;
      const resolvedMode = url.includes("groq.com") ? "groq" : "openai_compat";
      return new OpenAICompatProvider(key, url, resolvedMode);
    }
  }
  return new SimulatorProvider();
}
