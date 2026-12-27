import { readFile } from "node:fs/promises";
import { Pool } from "pg";
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(291734)");
  await client.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz DEFAULT now())",
  );
  const version = "001_requests";
  const existing = await client.query(
    "SELECT version FROM schema_migrations WHERE version=$1",
    [version],
  );
  if (!existing.rowCount) {
    await client.query(
      await readFile(
        new URL("../../migrations/001_requests.sql", import.meta.url),
        "utf8",
      ),
    );
    await client.query("INSERT INTO schema_migrations(version) VALUES($1)", [
      version,
    ]);
  }
  await client.query("COMMIT");
  console.log("Migration current:", version);
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
