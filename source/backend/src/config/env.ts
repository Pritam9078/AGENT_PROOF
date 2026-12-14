import { z } from "zod";
import path from "node:path";

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default("0.0.0.0"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().optional().default(""),
  DATABASE_PATH: z.string().default(path.resolve(process.cwd(), "data", "agentproof.db")),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  CORS_ORIGINS: z.string().default("http://localhost:5173,http://127.0.0.1:5173"),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_WINDOW: z.string().default("1 minute"),
  LLM_PROVIDER: z.enum(["simulator", "groq", "openai_compat"]).optional(),
  GROQ_API_KEY: z.string().optional().default(""),
  LLM_API_KEY: z.string().optional().default(""),
  LLM_BASE_URL: z.string().default("https://api.openai.com/v1"),
  LLM_DEFAULT_MODEL: z.string().default("openai/gpt-oss-20b"),
  BLOCKCHAIN_ADAPTER: z.enum(["memory", "evm"]).optional(),
  CHAIN_RPC_URL: z.string().optional().default(""),
  CHAIN_PRIVATE_KEY: z.string().optional().default(""),
  CHAIN_ID: z.string().optional().default("31337"),
  IDENTITY_REGISTRY_ADDRESS: z.string().optional().default(""),
  ASSET_REGISTRY_ADDRESS: z.string().optional().default(""),
  AGENT_REGISTRY_ADDRESS: z.string().optional().default(""),
  PROOF_REGISTRY_ADDRESS: z.string().optional().default(""),
});

export const env = EnvSchema.parse(process.env);
export const CORS_ORIGINS = env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);

export function effectiveProviderMode(): "simulator" | "groq" | "openai_compat" {
  if (env.LLM_PROVIDER) return env.LLM_PROVIDER;
  if (env.GROQ_API_KEY) return "groq";
  if (env.LLM_API_KEY) return env.LLM_BASE_URL.includes("groq.com") ? "groq" : "openai_compat";
  return "simulator";
}
