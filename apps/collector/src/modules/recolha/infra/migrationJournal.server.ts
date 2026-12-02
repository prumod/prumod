import type { Database } from "@prumod/db";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";

// The deploy (Alchemy's Neon.Project) journals applied migrations in public.__alchemy_migrations;
// drizzle's migrator (test fixtures, `bun run dev:db`) in drizzle.__drizzle_migrations. Both keep
// the migration's folder name in `name`; Alchemy may also keep «<folder>/migration.sql».

type Row = { name: string | null };

async function appliedNames(db: Database): Promise<string[]> {
  const journals = await db.execute<{ alchemy: boolean; drizzle: boolean }>(
    sql`SELECT to_regclass('public.__alchemy_migrations') IS NOT NULL AS alchemy,
               to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS drizzle`,
  );

  const [found] = journals.rows;
  const names: string[] = [];

  if (found?.alchemy) {
    const rows = await db.execute<Row>(sql`SELECT name FROM public.__alchemy_migrations`);

    names.push(...rows.rows.flatMap((row) => (row.name === null ? [] : [row.name])));
  }

  if (found?.drizzle) {
    const rows = await db.execute<Row>(sql`SELECT name FROM drizzle.__drizzle_migrations`);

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
