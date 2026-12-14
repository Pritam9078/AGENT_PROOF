import { describe, it, expect } from "vitest";
import { resolveModelForEndpoint } from "../src/integrations/llm/openaiCompatProvider.js";
import { resolveModelProvider } from "../src/integrations/llm/index.js";

describe("LLM Provider & Groq Alias Mapping", () => {
  it("maps legacy seeded model names to valid Groq Llama 3 models", () => {
    expect(resolveModelForEndpoint("gpt-4o-mini", "https://api.groq.com/openai/v1", "groq")).toBe("llama-3.1-8b-instant");
    expect(resolveModelForEndpoint("claude-3-5-sonnet", "https://api.groq.com/openai/v1", "groq")).toBe("llama-3.3-70b-versatile");
    expect(resolveModelForEndpoint("llama-3.3-70b-versatile", "https://api.groq.com/openai/v1", "groq")).toBe("llama-3.3-70b-versatile");
  });

  it("keeps standard model names untouched for OpenAI-compatible endpoints", () => {
    expect(resolveModelForEndpoint("gpt-4o-mini", "https://api.openai.com/v1", "openai_compat")).toBe("gpt-4o-mini");
  });

  it("falls back safely to deterministic simulator when no API key is set", () => {
    const provider = resolveModelProvider("groq");
    expect(provider.mode).toBe("simulator");
  });
});
