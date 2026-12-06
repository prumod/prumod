import { appendFile, cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { dumpCollection } from "../../src/dump";
import { dumpFileName, manifestFileName, type Manifest } from "../../src/manifest";
import { migrationFolders, copyMigrationsUpTo } from "../../src/migrations";
import { restoreCheck } from "../../src/restoreCheck";
import {
  adminUrl,
  createTestDatabase,
  dropDatabase,
  migrationsFolder,
  newestMigration,
  seedCollection,
  withAdmin,
  type TestDatabase,
} from "../support/disposableDatabase";

const collectionTablesMigration = "20261202170524_collection_tables";

/** How many scratch databases the restore check has left behind. */
async function scratchDatabases(): Promise<number> {
  const { rows } = await withAdmin((client) =>
    client.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_database WHERE datname LIKE 'restore_check_%'",
    ),
  );

  return rows[0]?.n ?? -1;
}

describe("#270 restore check", () => {
  let database: TestDatabase;
  let root: string;
  let dumpFolder: string;
  let manifest: Manifest;

  beforeAll(async () => {
    database = await createTestDatabase();
    await seedCollection(database.ownerUrl);
    root = await mkdtemp(join(tmpdir(), "backup-restore-"));
    dumpFolder = join(root, "dump");
    manifest = await dumpCollection({
      databaseUrl: database.backupUrl,
      migrationsFolder,
      outFolder: dumpFolder,
      date: "2026-12-06",
    });
  });

  afterAll(async () => {
    await dropDatabase(database.name);
    await rm(root, { recursive: true, force: true });
  });

  const check = (folder: string, previous?: Manifest) =>
    restoreCheck({ dumpFolder: folder, migrationsFolder, adminUrl: adminUrl(), previous });

  const copyDump = async (name: string) => {
    const target = join(root, name);

    await cp(dumpFolder, target, { recursive: true });

    return target;
  };

  test("restores the dump into a database migrated to the manifest's last migration, and passes", async () => {
    const result = await check(dumpFolder);

    expect(result.manifest).toEqual(manifest);
    expect(result.migrations).toEqual(await migrationFolders(migrationsFolder));
    expect(result.migrations.at(-1)).toBe(newestMigration);
  });

  test("migrates only up to the manifest's last migration, not the newer folders", async () => {
    const oldFolder = join(root, "migrations-to-collection-tables");
    const oldDump = join(root, "dump-of-the-older-schema");

    await copyMigrationsUpTo(migrationsFolder, collectionTablesMigration, oldFolder);
    await dumpCollection({
      databaseUrl: database.backupUrl,
      migrationsFolder: oldFolder,
      outFolder: oldDump,
      date: "2026-12-05",
    });

    const result = await check(oldDump);

    expect(result.manifest.lastMigration).toBe(collectionTablesMigration);
    expect(result.migrations.at(-1)).toBe(collectionTablesMigration);
    expect(result.migrations).not.toContain(newestMigration);
  });

  test("refuses a dump whose bytes differ from the manifest's checksum", async () => {
    const tampered = await copyDump("tampered-bytes");

    await appendFile(join(tampered, dumpFileName), "x");

    await expect(check(tampered)).rejects.toThrow(/checksum/);
  });

  test("refuses a dump whose restored row counts differ from the manifest, and drops its scratch database", async () => {
    const tampered = await copyDump("tampered-count");

    await writeFile(
      join(tampered, manifestFileName),
      JSON.stringify({
        ...manifest,
        rowCounts: { ...manifest.rowCounts, lote: manifest.rowCounts.lote + 1 },
      }),
    );

    await expect(check(tampered)).rejects.toThrow(/lote/);
    expect(await scratchDatabases()).toBe(0);
  });

  test("refuses counts that fall below the previous backup's", async () => {
    const previous = {
      ...manifest,
      rowCounts: { ...manifest.rowCounts, lote: manifest.rowCounts.lote + 1 },
    };

    await expect(check(dumpFolder, previous)).rejects.toThrow(/lote/);
  });

  test("passes when the counts equal or exceed the previous backup's", async () => {
    const previous = { ...manifest, rowCounts: { ...manifest.rowCounts, lote: 1 } };

    await expect(check(dumpFolder, previous)).resolves.toMatchObject({ manifest });
    expect(await scratchDatabases()).toBe(0);
  });
});
