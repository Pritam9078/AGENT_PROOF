import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDb, type Db } from "./client.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function runMigrations(dbInstance?: Db): Promise<void> {
  const db = dbInstance ?? getDb();
  const candidates = [
    path.join(__dirname, "migrations", "001_schema.sql"),
    path.resolve(__dirname, "../../src/database/migrations/001_schema.sql"),
  ];
  const schemaPath = candidates.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    throw new Error(`Could not locate 001_schema.sql in: ${candidates.join(", ")}`);
  }
  const sql = fs.readFileSync(schemaPath, "utf-8");
  await db.exec(sql);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMigrations()
    .then(() => console.log("AgentProof database migrations applied."))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
