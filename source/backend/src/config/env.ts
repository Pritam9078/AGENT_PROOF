import { z } from "zod";
import path from "node:path";

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default("0.0.0.0"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_PATH: z.string().default(path.resolve(process.cwd(), "data", "agentproof.db")),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  CORS_ORIGINS: z.string().default("http://localhost:5173,http://127.0.0.1:5173"),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_WINDOW: z.string().default("1 minute"),
  LLM_PROVIDER: z.enum(["simulator", "openai_compat"]).default("simulator"),
  LLM_API_KEY: z.string().optional().default(""),
  LLM_BASE_URL: z.string().default("https://api.openai.com/v1"),
  LLM_DEFAULT_MODEL: z.string().default("gpt-4o-mini"),
});

export const env = EnvSchema.parse(process.env);
export const CORS_ORIGINS = env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
