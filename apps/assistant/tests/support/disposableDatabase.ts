import { randomUUID } from "node:crypto";
import pg from "pg";

// The assistant's own copy of the disposable-database fixture (apps never import each other). It
// only clones the wrapper's migrated template database, which is all the assistant's tests need.

/** The password the test template gives the program roles (apps/web/tests/support/createTestTemplate.ts). */
const rolePassword = "local-test-only";

export type DisposableDatabase = {
  /** Direct connection as the database owner (the test wrapper's superuser). */
  readonly admin: pg.Pool;
  /** A Neon HTTP URL for this database as the owner or as a program role. */
  urlAs(role?: "cairn_assistant"): string;
  close(): Promise<void>;
};

// Requires the PostgreSQL test wrapper (TEST_DATABASE_URL, TEST_NEON_PORT, TEST_TEMPLATE_DATABASE).
export async function createDisposableDatabase(): Promise<DisposableDatabase> {
  const connectionString = process.env.TEST_DATABASE_URL;
  const neonPort = process.env.TEST_NEON_PORT;
  const template = process.env.TEST_TEMPLATE_DATABASE;

  if (!connectionString || !neonPort || !template)
    throw new Error("Run tests via the PostgreSQL test wrapper.");

  const name = "prumod_assistant_" + randomUUID().replaceAll("-", "");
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
      "CREATE DATABASE " + pg.escapeIdentifier(name) + " TEMPLATE " + pg.escapeIdentifier(template),
    );

    const adminUrl = new URL(connectionString);

    adminUrl.pathname = "/" + name;
    admin = new pg.Pool({ connectionString: adminUrl.toString() });
    admin.on("error", () => {});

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
