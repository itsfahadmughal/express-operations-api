import { Pool } from "pg";
import { createApp, demoAuthenticate } from "./app.js";
import { PgRepository, MemoryRepository } from "./repository.js";

if (process.env.DEMO_MODE !== "true")
  throw new Error(
    "This portfolio demo requires explicit DEMO_MODE=true; fixture authentication is not production-ready.",
  );
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : undefined;
if (!pool && process.env.STORAGE !== "memory")
  throw new Error(
    "DATABASE_URL required (or explicitly set STORAGE=memory for ephemeral demo)",
  );
if (pool) await pool.query("SELECT 1 FROM requests LIMIT 1");
const app = createApp(
  pool ? new PgRepository(pool) : new MemoryRepository(),
  demoAuthenticate,
);
const server = app.listen(Number(process.env.PORT ?? 3000), "127.0.0.1", () =>
  console.log("Demo API available on localhost"),
);
const shutdown = () => {
  server.close(() => {
    void pool?.end();
  });
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
