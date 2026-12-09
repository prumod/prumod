import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { collectionTables } from "../../src/manifest";
import { createTestDatabase, dropDatabase, type TestDatabase } from "../support/disposableDatabase";
import {
  privateTables,
  publicTablesOf,
  queryRows,
  tablesReadableBy,
  unclassifiedTables,
} from "../support/tables";

// Design «Backup»: a new public collection table must reach the backup, and a table that is not one
// must not. A migration that adds a table without naming it in the backup's lists makes both checks fail.
describe("#270 a new public table cannot leave the backup silently", () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await dropDatabase(database.name);
  });

  test("the lists of the backup name every public table of the migrated database", async () => {
    expect(unclassifiedTables(await publicTablesOf(database.ownerUrl))).toEqual([]);
  });

  test("a public table added and granted to cairn_backup, but named by no list, is reported", async () => {
    const added = await createTestDatabase();

    try {
      await queryRows(
        added.ownerUrl,
        "CREATE TABLE public.invoice (id integer PRIMARY KEY); GRANT SELECT ON public.invoice TO cairn_backup;",
      );

      expect(unclassifiedTables(await publicTablesOf(added.ownerUrl))).toEqual(["invoice"]);
      expect(await tablesReadableBy(added.ownerUrl, "cairn_backup")).toEqual(
        [...collectionTables, "invoice"].sort(),
      );
    } finally {
      await dropDatabase(added.name);
    }
  });

  test("the private list names only tables of the migrated database", async () => {
    const existing = new Set(await publicTablesOf(database.ownerUrl));

    expect(privateTables.filter((table) => !existing.has(table))).toEqual([]);
  });
});
