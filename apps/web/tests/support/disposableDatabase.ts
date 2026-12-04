import { randomUUID } from "node:crypto";
import pg from "pg";
import { createDb, type Database } from "@prumod/db";
import { migrate } from "drizzle-orm/neon-http/migrator";

/** The password the test wrapper gives the program roles; the roles stay NOLOGIN elsewhere. */
const rolePassword = "local-test-only";

export type DisposableDatabase = {
  /** The database as its owner: the web app's own connection, used to seed it. */
  readonly db: Database;
  /** Direct connection as the database owner, for fixtures that need plain SQL. */
  readonly admin: pg.Pool;
  /** A Neon HTTP URL for this database, as the owner or as one of the program roles. */
  urlAs(role?: "cairn_web"): string;
  close(): Promise<void>;
};

// A database with every migration applied, reached through the same Neon HTTP proxy the
// application uses. It clones the wrapper's migrated template database; a custom migrations folder
// starts empty and migrates instead. Requires the PostgreSQL test wrapper (TEST_DATABASE_URL,
// TEST_NEON_PORT, TEST_TEMPLATE_DATABASE).
export async function createDisposableDatabase(
  migrationsFolder?: string,
): Promise<DisposableDatabase> {
  const connectionString = process.env.TEST_DATABASE_URL;
  const neonPort = process.env.TEST_NEON_PORT;
  const template = process.env.TEST_TEMPLATE_DATABASE;

  if (!connectionString || !neonPort || !template)
    throw new Error("Run tests via the PostgreSQL test wrapper.");

  const name = "prumod_disposable_" + randomUUID().replaceAll("-", "");
  const identifier = pg.escapeIdentifier(name);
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
    await root.query(
      "CREATE DATABASE " +
        identifier +
        (migrationsFolder === undefined ? " TEMPLATE " + pg.escapeIdentifier(template) : ""),
    );

    const adminUrl = new URL(connectionString);

    adminUrl.pathname = "/" + name;
    admin = new pg.Pool({ connectionString: adminUrl.toString() });
    admin.on("error", () => {});

    const db: Database = createDb({ DATABASE_URL: urlAs() });

    // The template is already migrated, and the wrapper gave the program roles their login.
    if (migrationsFolder !== undefined) await migrate(db, { migrationsFolder });

    const opened = admin;

    return {
      db,
      admin: opened,
      urlAs,
      async close() {
        try {
          await opened.end();
          await root.query("DROP DATABASE " + identifier + " WITH (FORCE)");
        } finally {
          await root.end();
        }
      },
    };
  } catch (error) {
    await admin?.end().catch(() => {});
    await root.query("DROP DATABASE IF EXISTS " + identifier + " WITH (FORCE)").catch(() => {});
    await root.end();
    throw error;
  }
}
