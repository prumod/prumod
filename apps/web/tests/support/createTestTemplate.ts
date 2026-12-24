import { fileURLToPath } from "node:url";
import pg from "pg";
import { createDb } from "@prumod/db";
import { migrate } from "drizzle-orm/neon-http/migrator";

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

  for (const role of ["cairn_collector", "cairn_web", "cairn_backup", "cairn_assistant"]) {
    await root.query(
      `ALTER ROLE ${pg.escapeIdentifier(role)} LOGIN PASSWORD ${pg.escapeLiteral(rolePassword)}`,
    );
  }

  await root.query("ALTER DATABASE " + identifier + " WITH ALLOW_CONNECTIONS false");
  await root.query(
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
    [name],
  );
} finally {
  await root.end();
}
