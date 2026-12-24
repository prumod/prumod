import { randomUUID } from "node:crypto";
import pg from "pg";
import { createDb, type Database } from "@prumod/db";
import { migrate } from "drizzle-orm/neon-http/migrator";

const rolePassword = "local-test-only";

export type DisposableDatabase = {
  readonly db: Database;
  readonly admin: pg.Pool;
  urlAs(role?: "cairn_web"): string;
  close(): Promise<void>;
};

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
