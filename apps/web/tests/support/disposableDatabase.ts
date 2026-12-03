import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { createDb, type Database } from "@prumod/db";
import { migrate } from "drizzle-orm/neon-http/migrator";

/** The password the test databases give the program roles; the roles stay NOLOGIN elsewhere. */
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

// A fresh database with every migration applied, reached through the same Neon HTTP proxy the
// application uses. Requires the PostgreSQL test wrapper (TEST_DATABASE_URL, TEST_NEON_PORT).
export async function createDisposableDatabase(
  migrationsFolder?: string,
): Promise<DisposableDatabase> {
  const connectionString = process.env.TEST_DATABASE_URL;
  const neonPort = process.env.TEST_NEON_PORT;

  if (!connectionString || !neonPort) throw new Error("Run tests via the PostgreSQL test wrapper.");

  const name = "prumod_disposable_" + randomUUID().replaceAll("-", "");
  const identifier = pg.escapeIdentifier(name);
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
    await root.query("CREATE DATABASE " + identifier);

    const adminUrl = new URL(connectionString);

    adminUrl.pathname = "/" + name;
    admin = new pg.Pool({ connectionString: adminUrl.toString() });

    const db: Database = createDb({ DATABASE_URL: urlAs() });

    await migrate(db, {
      migrationsFolder:
        migrationsFolder ??
        fileURLToPath(new URL("../../../../packages/db/migrations", import.meta.url)),
    });

    // The migrations create the roles without a login; only a test database lets them sign in.
    const exists = await root.query("SELECT 1 FROM pg_roles WHERE rolname = 'cairn_web'");

    if (exists.rowCount === 1)
      await root.query(`ALTER ROLE cairn_web LOGIN PASSWORD ${pg.escapeLiteral(rolePassword)}`);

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
