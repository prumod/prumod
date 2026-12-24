import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { dumpDatabase } from "../../src/dump";
import { dumpFileName, manifestFileName, sha256Of } from "../../src/manifest";
import { storageLimitBytes } from "../../src/storage";
import {
  createTestDatabase,
  dropDatabase,
  seedCollection,
  seededCounts,
  type TestDatabase,
} from "../support/disposableDatabase";
import { queryRows } from "../support/tables";

describe("#497 daily dump of the whole database", () => {
  let database: TestDatabase;
  let root: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    await seedCollection(database.ownerUrl);
    root = await mkdtemp(join(tmpdir(), "backup-dump-"));
  });

  afterAll(async () => {
    await dropDatabase(database.name);
    await rm(root, { recursive: true, force: true });
  });

  test("the manifest counts the rows of every table, private ones included", async () => {
    const outFolder = join(root, "dump");

    const manifest = await dumpDatabase({
      databaseUrl: database.backupUrl,
      outFolder,
      date: "2026-12-06",
    });

    const tables = await queryRows<{ table: string }>(
      database.ownerUrl,
      `SELECT schemaname || '.' || tablename AS table FROM pg_tables
        WHERE schemaname IN ('public', 'drizzle')`,
    );

    expect(Object.keys(manifest.rowCounts).sort()).toEqual(tables.map((row) => row.table).sort());
    expect(manifest.rowCounts).toMatchObject({ ...seededCounts, "public.session": 0 });
    expect(manifest.checksum).toBe(await sha256Of(join(outFolder, dumpFileName)));
    expect(JSON.parse(await readFile(join(outFolder, manifestFileName), "utf8"))).toEqual(manifest);
  });

  test("a new table that cairn_backup may not read stops the backup, so it cannot be left out silently", async () => {
    const added = await createTestDatabase();

    try {
      await queryRows(added.ownerUrl, "CREATE TABLE public.invoice (id integer PRIMARY KEY)");

      await expect(
        dumpDatabase({
          databaseUrl: added.backupUrl,
          outFolder: join(root, "ungranted"),
          date: "2026-12-06",
        }),
      ).rejects.toThrow(/permission denied for table invoice/);
    } finally {
      await dropDatabase(added.name);
    }
  });

  test("the run fails when the database uses more than the storage limit, and writes no dump (design «Backup»: 400 MB)", async () => {
    const folder = join(root, "too-big");

    await expect(
      dumpDatabase({
        databaseUrl: database.backupUrl,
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
});
