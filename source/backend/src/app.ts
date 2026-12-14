import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { ZodError } from "zod";
import { CORS_ORIGINS, effectiveProviderMode, env } from "./config/env.js";
import { getDb } from "./database/client.js";
import { AppError } from "./core/errors.js";
import { attachActorContext } from "./api/authMiddleware.js";
import { overviewRoutes } from "./api/overviewRoutes.js";
import { authRoutes } from "./api/authRoutes.js";
import { agentRoutes } from "./api/agentRoutes.js";
import { workflowRoutes } from "./api/workflowRoutes.js";
import { observabilityRoutes } from "./api/observabilityRoutes.js";
import { governanceRoutes } from "./api/governanceRoutes.js";
import { approvalRoutes } from "./api/approvalRoutes.js";
import { analyticsRoutes } from "./api/analyticsRoutes.js";
import { settingsRoutes } from "./api/settingsRoutes.js";
import { adminRoutes } from "./api/adminRoutes.js";
import { evalRoutes } from "./api/evalRoutes.js";

export async function buildApp(opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger === false ? false : { level: env.LOG_LEVEL },
    trustProxy: true,
    bodyLimit: 1024 * 1024,
  });

  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    const raw = typeof body === "string" ? body.trim() : "";
    if (!raw) {
      done(null, {});
      return;
    }
    try {
      done(null, JSON.parse(raw));
    } catch (e: any) {
      const err: any = new Error(e?.message ?? "Invalid JSON payload");
      err.statusCode = 400;
      done(err, undefined);
    }
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (CORS_ORIGINS.includes("*")) return cb(null, true);
      const allowed =
        CORS_ORIGINS.includes(origin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
        /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin);
      cb(null, allowed);
    },
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["content-type", "authorization", "x-workspace-id", "x-operator-role", "x-operator-name"],
  });

  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW,
  });

  app.addHook("onRequest", attachActorContext);

  app.get("/api/health", async () => ({
    status: "ok",
    service: "agentproof-control-tower",
    runtimeMode: effectiveProviderMode(),
    database: getDb().kind,
  }));

  app.setErrorHandler((err: any, request, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.status).send({ error: err.code, message: err.message, details: err.details ?? null });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: "VALIDATION_ERROR", message: err.issues[0]?.message ?? "Invalid payload", details: err.issues });
    }
    if (err?.statusCode === 429) {
      return reply.code(429).send({ error: "RATE_LIMITED", message: "Too many requests." });
    }
    if (err?.statusCode === 400) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: err.message ?? "Bad request" });
    }
    request.log.error({ err }, "Unhandled AgentProof API error");
    return reply.code(500).send({ error: "INTERNAL_ERROR", message: "Unexpected server error." });
  });

  app.setNotFoundHandler((req, reply) => {
    reply.code(404).send({ error: "NOT_FOUND", message: `No route for ${req.method} ${req.url}` });
  });

  await app.register(authRoutes);
  await app.register(overviewRoutes);
  await app.register(agentRoutes);
  await app.register(workflowRoutes);
  await app.register(observabilityRoutes);
  await app.register(governanceRoutes);
  await app.register(approvalRoutes);
  await app.register(analyticsRoutes);
  await app.register(settingsRoutes);
  await app.register(adminRoutes);
  await app.register(evalRoutes);

  return app;
}
