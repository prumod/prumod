import { fileURLToPath } from "node:url";
import pg from "pg";
import { createDb } from "@prumod/db";
import { migrate } from "drizzle-orm/neon-http/migrator";

// Run once per test run by scripts/with-test-postgres.mjs, before any test starts. It migrates a
// single database, gives the program roles their test login, and leaves the database as a template
// that every test fixture clones (`CREATE DATABASE … TEMPLATE`) instead of migrating its own.

/** The password the test databases give the program roles; the roles stay NOLOGIN elsewhere. */
const rolePassword = "local-test-only";

const connectionString = process.env.TEST_DATABASE_URL;
const neonPort = process.env.TEST_NEON_PORT;
const name = process.env.TEST_TEMPLATE_DATABASE;

if (!connectionString || !neonPort || !name) {
  throw new Error(
    "Run via scripts/with-test-postgres.mjs (TEST_DATABASE_URL, TEST_NEON_PORT, TEST_TEMPLATE_DATABASE).",
  );
}

const identifier = pg.escapeIdentifier(name);
const root = new pg.Pool({ connectionString });

root.on("error", () => {});

try {
  await root.query("CREATE DATABASE " + identifier);

  const url = new URL(connectionString);

  url.pathname = "/" + name;
  url.hostname = "db.localtest.me";
  url.port = neonPort;

  await migrate(createDb({ DATABASE_URL: url.toString() }), {
    migrationsFolder: fileURLToPath(new URL("../../../../packages/db/migrations", import.meta.url)),
  });

  // The migrations create the roles without a login, in the cluster. Only a test cluster lets them
  // sign in, and doing it once here keeps the fixtures from altering a shared role concurrently.
  for (const role of ["cairn_collector", "cairn_web", "cairn_backup", "cairn_assistant"]) {
    await root.query(
      `ALTER ROLE ${pg.escapeIdentifier(role)} LOGIN PASSWORD ${pg.escapeLiteral(rolePassword)}`,
    );
  }

  // CREATE DATABASE … TEMPLATE fails while anyone is connected to the template. The Neon HTTP
  // proxy keeps its pooled connections, so close them and refuse new ones.
  await root.query("ALTER DATABASE " + identifier + " WITH ALLOW_CONNECTIONS false");
  await root.query(
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
    [name],
  );
} finally {
  await root.end();
}
