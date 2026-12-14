import { env } from "../../config/env.js";
import { SimulatorProvider } from "./simulatorProvider.js";
import { OpenAICompatProvider } from "./openaiCompatProvider.js";
import type { ModelProvider } from "./types.js";

export function resolveModelProvider(overrideMode?: string): ModelProvider {
  const mode = overrideMode ?? env.LLM_PROVIDER;
  if (mode === "openai_compat" && env.LLM_API_KEY) {
    return new OpenAICompatProvider(env.LLM_API_KEY, env.LLM_BASE_URL);
  }
  return new SimulatorProvider();
}
