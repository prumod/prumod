import { readdirSync } from "node:fs";
import { createDb } from "@prumod/db";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDisposableDatabase,
  migrationsFolder,
} from "../../../../../../tests/support/disposableDatabase";
import type { DisposableDatabase } from "../../../../../../tests/support/disposableDatabase";
import { unappliedMigrations } from "./unappliedMigrations";

// Typical tests: the schemaBehind check, as cairn_collector, when one of the two migration journals
// exists but the role was never granted it (a journal created after the roles migration ran).
// Each test migrates its own database, which takes longer than a test's default time.

const migrating = { timeout: 120_000 };

const folders = readdirSync(migrationsFolder, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const alchemyJournal = `CREATE TABLE public.__alchemy_migrations (
  id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint, name text,
  applied_at timestamp with time zone DEFAULT now())`;

let database: DisposableDatabase | undefined;

afterEach(async () => {
  await database?.close();
  database = undefined;
});

function asCollector(on: DisposableDatabase) {
  return createDb({ DATABASE_URL: on.urlAs("cairn_collector") });
}

describe("unappliedMigrations", () => {
  it(
    "reads the drizzle journal and skips a deploy journal it may not read",
    migrating,
    async () => {
      database = await createDisposableDatabase();
      await database.admin.query(alchemyJournal);

      expect(await unappliedMigrations(asCollector(database), migrationsFolder)).toEqual([]);
    },
  );

  it("reads the deploy journal and skips a drizzle schema it may not use", migrating, async () => {
    database = await createDisposableDatabase(undefined, {
      prepare: async (admin) => {
        await admin.query(alchemyJournal);
      },
    });

    for (const name of folders)
      await database.admin.query(
        "INSERT INTO public.__alchemy_migrations (hash, name) VALUES ('test', $1)",
        [name],
      );

    await database.admin.query("REVOKE ALL ON drizzle.__drizzle_migrations FROM cairn_collector");
    await database.admin.query("REVOKE USAGE ON SCHEMA drizzle FROM cairn_collector");

    expect(await unappliedMigrations(asCollector(database), migrationsFolder)).toEqual([]);
  });
});
