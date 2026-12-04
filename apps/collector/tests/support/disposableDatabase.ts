import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createDb } from "@prumod/db";
import { migrate } from "drizzle-orm/neon-http/migrator";
import pg from "pg";

export const migrationsFolder = fileURLToPath(
  new URL("../../../../packages/db/migrations", import.meta.url),
);

/** The password the test wrapper gives the program roles; the roles stay NOLOGIN elsewhere. */
const rolePassword = "local-test-only";

export type DisposableDatabase = {
  /** Direct connection as the database owner (the test wrapper's superuser). */
  readonly admin: pg.Pool;
  /** A Neon HTTP URL for this database as the owner or as one of the program roles. */
  urlAs(role?: "cairn_collector" | "cairn_web" | "cairn_backup"): string;
  close(): Promise<void>;
};

// A database through the same local Neon HTTP proxy the programs use, with the migrations applied.
// With the default migrations and no `prepare` hook it clones the wrapper's migrated template
// database; otherwise it starts empty and migrates the migrations of `folder`. Requires the
// PostgreSQL test wrapper (TEST_DATABASE_URL, TEST_NEON_PORT, TEST_TEMPLATE_DATABASE).
export async function createDisposableDatabase(
  folder: string = migrationsFolder,
  options: { prepare?: (database: pg.Pool) => Promise<void> } = {},
): Promise<DisposableDatabase> {
  const connectionString = process.env.TEST_DATABASE_URL;
  const neonPort = process.env.TEST_NEON_PORT;
  const template = process.env.TEST_TEMPLATE_DATABASE;

  if (!connectionString || !neonPort || !template)
    throw new Error("Run tests via the PostgreSQL test wrapper.");

  const name = "prumod_collector_" + randomUUID().replaceAll("-", "");
  const root = new pg.Pool({ connectionString });

  // DROP DATABASE … WITH (FORCE) ends the pools' connections; that is not a failure.
  root.on("error", () => {});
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
    const cloned = folder === migrationsFolder && options.prepare === undefined;

    await root.query(
      "CREATE DATABASE " +
        pg.escapeIdentifier(name) +
        (cloned ? " TEMPLATE " + pg.escapeIdentifier(template) : ""),
    );

    const adminUrl = new URL(connectionString);

    adminUrl.pathname = "/" + name;
    admin = new pg.Pool({ connectionString: adminUrl.toString() });
    admin.on("error", () => {});
    await options.prepare?.(admin);

    // The template is already migrated, and the wrapper gave the program roles their login.
    if (!cloned) await migrate(createDb({ DATABASE_URL: urlAs() }), { migrationsFolder: folder });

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
