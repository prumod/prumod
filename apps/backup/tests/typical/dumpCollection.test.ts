import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { dumpCollection } from "../../src/dump";
import { storageLimitBytes } from "../../src/storage";
import { collectionTables, dumpFileName, manifestFileName, sha256Of } from "../../src/manifest";
import { runTool } from "../../src/pgTool";
import {
  createTestDatabase,
  dropDatabase,
  migrationsFolder,
  newestMigration,
  seedCollection,
  seededCounts,
  type TestDatabase,
} from "../support/disposableDatabase";
import { publicTablesOf, tablesReadableBy, unclassifiedTables } from "../support/tables";

describe("#270 daily dump of the collection tables", () => {
  let database: TestDatabase;
  let root: string;
  let outFolder: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    await seedCollection(database.ownerUrl);
    root = await mkdtemp(join(tmpdir(), "backup-dump-"));
    outFolder = join(root, "dump");
  });

  afterAll(async () => {
    await dropDatabase(database.name);
    await rm(root, { recursive: true, force: true });
  });

  test("the manifest counts the rows of each collection table and names the last migration", async () => {
    const manifest = await dumpCollection({
      databaseUrl: database.backupUrl,
      migrationsFolder,
      outFolder,
      date: "2026-12-06",
    });

    expect(manifest).toEqual({
      date: "2026-12-06",
      lastMigration: newestMigration,
      rowCounts: seededCounts,
      checksum: await sha256Of(join(outFolder, dumpFileName)),
    });
    expect(JSON.parse(await readFile(join(outFolder, manifestFileName), "utf8"))).toEqual(manifest);
  });

  test("the dump holds data for the seven collection tables and no other table", async () => {
    const listing = await runTool("pg_restore", ["--list", join(outFolder, dumpFileName)]);

    const dumped = [...listing.matchAll(/TABLE DATA public (\S+)/g)].flatMap((match) =>
      match[1] === undefined ? [] : [match[1]],
    );

    expect(dumped.sort()).toEqual([...collectionTables].sort());
  });

  test("the dump's table of contents holds the data of the seven tables and no other entry", async () => {
    const listing = await runTool("pg_restore", ["--list", join(outFolder, dumpFileName)]);

    // The header lines (';') and the encoding, string and search-path entries are not table entries.
    const entries = listing
      .split("\n")
      .filter(
        (line) =>
          line !== "" &&
          !line.startsWith(";") &&
          !/^\d+; \d+ \d+ (ENCODING|STDSTRINGS|SEARCHPATH) - /.test(line),
      );

    const tableData = entries.flatMap((line) => {
      const match = /^\d+; \d+ \d+ TABLE DATA public (\S+) \S+$/.exec(line);

      return match?.[1] === undefined ? [] : [match[1]];
    });

    expect(entries).toHaveLength(collectionTables.length);
    expect(tableData.sort()).toEqual([...collectionTables].sort());
  });

  test("the run fails when the database uses more than the storage limit, and writes no dump (design «Backup»: 400 MB)", async () => {
    const folder = join(root, "too-big");

    await expect(
      dumpCollection({
        databaseUrl: database.backupUrl,
        migrationsFolder,
        outFolder: folder,
        date: "2026-12-06",
        storageLimitBytes: 1,
      }),
    ).rejects.toThrow(/uses \d+(\.\d+)? MB, above the 0(\.\d+)? MB limit/);

    expect(await readdir(folder)).toEqual([]);
  });

  test("the storage limit is 400 MB", () => {
    expect(storageLimitBytes).toBe(400 * 1024 * 1024);
  });

  test("cairn_backup reads exactly the collection tables, and the database holds no unclassified public table", async () => {
    expect(await tablesReadableBy(database.ownerUrl, "cairn_backup")).toEqual(
      [...collectionTables].sort(),
    );
    expect(unclassifiedTables(await publicTablesOf(database.ownerUrl))).toEqual([]);
  });
});
