import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { copyMigrationsUpTo, lastMigration, migrationFolders } from "../../src/migrations";
import { migrationsFolder, newestMigration } from "../support/disposableDatabase";

const collectionTablesMigration = "20261202170524_collection_tables";

describe("#270 migration folders the restore check copies", () => {
  test("the newest folder of the history is the newest migration", async () => {
    expect(await lastMigration(migrationsFolder)).toBe(newestMigration);
  });

  test("copies the folders up to and including the named migration, and no later one", async () => {
    const scratch = await mkdtemp(join(tmpdir(), "backup-migrations-"));

    try {
      const destination = join(scratch, "upto");

      const copied = await copyMigrationsUpTo(
        migrationsFolder,
        collectionTablesMigration,
        destination,
      );

      const all = await migrationFolders(migrationsFolder);

      expect(copied).toEqual(all.slice(0, all.indexOf(collectionTablesMigration) + 1));
      expect((await readdir(destination)).sort()).toEqual(copied);
      expect(
        await readFile(join(destination, collectionTablesMigration, "migration.sql"), "utf8"),
      ).toContain("CREATE TABLE");
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  });

  test("refuses a migration that the folder does not hold", async () => {
    const scratch = await mkdtemp(join(tmpdir(), "backup-migrations-"));

    try {
      await expect(
        copyMigrationsUpTo(migrationsFolder, "20991231000000_missing", join(scratch, "upto")),
      ).rejects.toThrow("20991231000000_missing");
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  });

  test("orders by name and takes the newest folder, ignoring files and folders that are not migrations", async () => {
    const scratch = await mkdtemp(join(tmpdir(), "backup-migrations-"));

    try {
      await mkdir(join(scratch, "20260101000000_first"));
      await mkdir(join(scratch, "20261231235959_last"));
      await mkdir(join(scratch, "meta"));
      await mkdir(join(scratch, "20279999999999"));
      await writeFile(join(scratch, "20279999999999_a_file.sql"), "");

      expect(await migrationFolders(scratch)).toEqual([
        "20260101000000_first",
        "20261231235959_last",
      ]);
      expect(await lastMigration(scratch)).toBe("20261231235959_last");
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  });

  test("copies a synthetic history up to a named folder, and nothing newer", async () => {
    const scratch = await mkdtemp(join(tmpdir(), "backup-migrations-"));

    try {
      await mkdir(join(scratch, "history", "20260101000000_a"), { recursive: true });
      await mkdir(join(scratch, "history", "20260102000000_b"), { recursive: true });
      await mkdir(join(scratch, "history", "20260103000000_c"), { recursive: true });
      await writeFile(join(scratch, "history", "20260102000000_b", "migration.sql"), "SELECT 1;");

      const copied = await copyMigrationsUpTo(
        join(scratch, "history"),
        "20260102000000_b",
        join(scratch, "upto"),
      );

      expect(copied).toEqual(["20260101000000_a", "20260102000000_b"]);
      expect((await readdir(join(scratch, "upto"))).sort()).toEqual(copied);
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  });
});
