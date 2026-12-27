import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp, demoAuthenticate } from "../src/app.js";
import { MemoryRepository, PgRepository } from "../src/repository.js";
import { canTransition, type Repository } from "../src/domain.js";
import { Pool } from "pg";

test("workflow only advances through permitted states", () => {
  assert.equal(canTransition("open", "in_review"), true);
  assert.equal(canTransition("in_review", "resolved"), true);
  assert.equal(canTransition("open", "resolved"), false);
  assert.equal(canTransition("resolved", "open"), false);
});
async function exercise(repo: Repository) {
  const server = createApp(repo, demoAuthenticate).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port;
  const call = (path: string, token?: string, method = "GET", body?: unknown) =>
    fetch(base + path, {
      method,
      headers: {
        ...(token ? { authorization: "Bearer " + token } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const north = "demo-north-member",
    manager = "demo-north-manager",
    south = "demo-south-manager";
  try {
    assert.equal((await call("/health")).status, 200);
    assert.equal((await call("/v1/requests")).status, 401);
    assert.equal((await call("/v1/requests", "constructor")).status, 401);
    assert.equal(
      (
        await call("/v1/requests", north, "POST", {
          title: "x",
          description: "z",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call("/v1/requests", north, "POST", {
          title: "Valid ticket",
          description: "Synthetic",
          tenant: "south-demo",
        })
      ).status,
      400,
    );
    const created = await call("/v1/requests", north, "POST", {
      title: "Validate delivery note",
      description: "Synthetic example",
    });
    assert.equal(created.status, 201);
    const ticket = await created.json();
    assert.equal(ticket.tenant, "north-demo");
    assert.equal(ticket.status, "open");
    const path = "/v1/requests/" + ticket.id;
    assert.equal((await call(path, south)).status, 404);
    assert.equal(
      (await call(path + "/status", south, "PATCH", { status: "in_review" }))
        .status,
      404,
    );
    assert.equal(
      (await call(path + "/status", north, "PATCH", { status: "in_review" }))
        .status,
      403,
    );
    assert.equal(
      (await call(path + "/status", manager, "PATCH", { status: "resolved" }))
        .status,
      409,
    );
    assert.equal(
      (await call(path + "/status", manager, "PATCH", { status: "in_review" }))
        .status,
      200,
    );
    const results = await Promise.all([
      call(path + "/status", manager, "PATCH", { status: "resolved" }),
      call(path + "/status", manager, "PATCH", { status: "resolved" }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const filtered = await call(
      "/v1/requests?status=resolved&limit=1&offset=0",
      manager,
    );
    const data = await filtered.json();
    assert.equal(data.data.length, 1);
    assert.equal(data.data[0].id, ticket.id);
    assert.equal(data.pagination.limit, 1);
    const other = await (await call("/v1/requests", south)).json();
    assert.equal(other.data.length, 0);
    assert.equal((await call("/v1/requests?limit=101", north)).status, 400);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}
test("HTTP contract with ephemeral memory adapter", async () =>
  exercise(new MemoryRepository()));
test(
  "HTTP contract with migrated PostgreSQL adapter",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    try {
      // Requires a disposable, freshly migrated test DB.
      const { rows } = await pool.query(
        "SELECT count(*)::int AS n FROM requests",
      );
      assert.equal(rows[0].n, 0, "Use a fresh disposable test database");
      await exercise(new PgRepository(pool));
    } finally {
      await pool.end();
    }
  },
);
