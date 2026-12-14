import { env } from "./config/env.js";
import { runMigrations } from "./database/migrate.js";
import { seedDatabase } from "./database/seed.js";
import { buildApp } from "./app.js";

try {
  process.loadEnvFile();
} catch {
  // .env optional; falls back to process.env and schema defaults
}

async function start() {
  runMigrations();
  seedDatabase();

  const app = await buildApp({ logger: true });
  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`AgentProof Control Tower API listening on http://${env.HOST}:${env.PORT}`);
}

start().catch((err) => {
  console.error("Failed to start AgentProof backend:", err);
  process.exit(1);
});
