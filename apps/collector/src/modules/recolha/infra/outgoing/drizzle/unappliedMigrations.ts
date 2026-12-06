import type { Database } from "@prumod/db";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";

// The deploy (Alchemy's Neon.Project) journals applied migrations in public.__alchemy_migrations;
// drizzle's migrator (test fixtures, `bun run dev:db`) in drizzle.__drizzle_migrations. Both keep
// the migration's folder name in `name`; Alchemy may also keep «<folder>/migration.sql».

type MigrationEntry = { name: string | null };

/**
 * The names in each journal this role may read. A journal created after the roles migration ran
 * has no grant for the collector: it counts as absent, so a migration only it records reads as
 * unapplied and the run stops with schemaBehind instead of failing on a permission error.
 * `to_regclass` itself fails without USAGE on the schema, hence the schema check first.
 */
async function appliedNames(db: Database): Promise<string[]> {
  const journals = await db.execute<{ alchemy: boolean | null; drizzle: boolean | null }>(
    sql`SELECT coalesce(has_table_privilege(to_regclass('public.__alchemy_migrations'), 'SELECT'), false) AS alchemy,
               CASE WHEN EXISTS (SELECT 1 FROM pg_namespace
                                  WHERE nspname = 'drizzle' AND has_schema_privilege(oid, 'USAGE'))
                    THEN coalesce(has_table_privilege(to_regclass('drizzle.__drizzle_migrations'), 'SELECT'), false)
                    ELSE false END AS drizzle`,
  );

  const [found] = journals.rows;
  const names: string[] = [];

  if (found?.alchemy) {
    const rows = await db.execute<MigrationEntry>(
      sql`SELECT name FROM public.__alchemy_migrations`,
    );

    names.push(...rows.rows.flatMap((row) => (row.name === null ? [] : [row.name])));
  }

  if (found?.drizzle) {
    const rows = await db.execute<MigrationEntry>(
      sql`SELECT name FROM drizzle.__drizzle_migrations`,
    );

    names.push(...rows.rows.flatMap((row) => (row.name === null ? [] : [row.name])));
  }

  return names;
}

/**
 * The migrations of `migrationsFolder` (the checkout's) that the database has not applied. Any
 * one means the schema is behind the code: the collector must write nothing.
 */
export async function unappliedMigrations(db: Database, migrationsFolder: string) {
  const applied = await appliedNames(db);

  return readMigrationFiles({ migrationsFolder })
    .map((migration) => migration.name)
    .filter((name) => !applied.some((done) => done === name || done.startsWith(name + "/")));
}
