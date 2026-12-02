import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createDb } from "@prumod/db";
import { migrate } from "drizzle-orm/neon-http/migrator";
import pg from "pg";

export const migrationsFolder = fileURLToPath(
  new URL("../../../../packages/db/migrations", import.meta.url),
);

/** The password the test databases give the program roles; the roles stay NOLOGIN elsewhere. */
const rolePassword = "local-test-only";

export type DisposableDatabase = {
  /** Direct connection as the database owner (the test wrapper's superuser). */
  readonly admin: pg.Pool;
  /** A Neon HTTP URL for this database as the owner or as one of the program roles. */
  urlAs(role?: "cairn_collector" | "cairn_web" | "cairn_backup"): string;
  close(): Promise<void>;
};

// A fresh database through the same local Neon HTTP proxy the programs use, with the migrations of
// `folder` applied. Requires the PostgreSQL test wrapper (TEST_DATABASE_URL, TEST_NEON_PORT).
export async function createDisposableDatabase(
  folder: string = migrationsFolder,
  options: { prepare?: (database: pg.Pool) => Promise<void> } = {},
): Promise<DisposableDatabase> {
  const connectionString = process.env.TEST_DATABASE_URL;
  const neonPort = process.env.TEST_NEON_PORT;

  if (!connectionString || !neonPort) throw new Error("Run tests via the PostgreSQL test wrapper.");

  const name = "prumod_collector_" + randomUUID().replaceAll("-", "");
  const root = new pg.Pool({ connectionString });
  let admin: pg.Pool | undefined;

  const urlAs = (role?: string) => {
    const url = new URL(connectionString);

    url.pathname = "/" + name;
    url.hostname = "db.localtest.me";
    url.port = neonPort;

    if (role !== undefined) {
      url.username = role;
      url.password = rolePassword;
    }

    return url.toString();
  };

  try {
    await root.query("CREATE DATABASE " + pg.escapeIdentifier(name));

    const adminUrl = new URL(connectionString);

    adminUrl.pathname = "/" + name;
    admin = new pg.Pool({ connectionString: adminUrl.toString() });
    await options.prepare?.(admin);
    await migrate(createDb({ DATABASE_URL: urlAs() }), { migrationsFolder: folder });

    // The migrations create the roles without a login; only a test database lets them sign in.
    for (const role of ["cairn_collector", "cairn_web", "cairn_backup"]) {
      const exists = await root.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);

      if (exists.rowCount === 1)
        await root.query(
          `ALTER ROLE ${pg.escapeIdentifier(role)} LOGIN PASSWORD ${pg.escapeLiteral(rolePassword)}`,
        );
    }

    const opened = admin;

    return {
      admin: opened,
      urlAs,
      async close() {
        try {
          await opened.end();
          await root.query("DROP DATABASE " + pg.escapeIdentifier(name) + " WITH (FORCE)");
        } finally {
          await root.end();
        }
      },
    };
  } catch (error) {
    await admin?.end().catch(() => {});
    await root
      .query("DROP DATABASE IF EXISTS " + pg.escapeIdentifier(name) + " WITH (FORCE)")
      .catch(() => {});
    await root.end();
    throw error;
  }
}
