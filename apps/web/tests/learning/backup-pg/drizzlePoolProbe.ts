// Run by backup.learning.test.ts under Bun, not Node: the finding is that drizzle(pool) fails on Bun 1.4.5.
// It prints one JSON line with the outcome of each connection form.
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const url = process.env.LEARNING_PROBE_URL;

if (url === undefined) {
  throw new Error("LEARNING_PROBE_URL is not set.");
}

const pool = new Pool({ connectionString: url });

// The typed signature takes a connection string or a config, not a Pool. This call is the finding:
// it fails at runtime under Bun. If a future drizzle type accepts a Pool, this line fails the typecheck.
// @ts-expect-error drizzle's types reject a Pool; the runtime failure is what this probe records.
const poolDb = drizzle(pool);

const viaPool = await poolDb.execute(`SELECT 1 AS one`).then(
  () => "ok",
  (error: Error) => String(error.cause ?? error),
);

await pool.end();

const db = drizzle({ connection: url });

const viaConnection = await db.execute(`SELECT 1 AS one`).then(
  () => "ok",
  (error: Error) => String(error),
);

await db.$client.end();

console.log(JSON.stringify({ viaPool, viaConnection }));
