import { appendFile, cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { dumpDatabase } from "../../src/dump";
import { dumpFileName, manifestFileName, sha256Of, type Manifest } from "../../src/manifest";
import { restoreCheck } from "../../src/restoreCheck";
import {
  adminUrl,
  createTestDatabase,
  dropDatabase,
  seedCollection,
  withAdmin,
  type TestDatabase,
} from "../support/disposableDatabase";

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
    manifest = await dumpDatabase({
      databaseUrl: database.backupUrl,
      outFolder: dumpFolder,
      date: "2026-12-06",
    });
  });

  afterAll(async () => {
    await dropDatabase(database.name);
    await rm(root, { recursive: true, force: true });
  });

  const check = (folder: string, previous?: Manifest) =>
    restoreCheck({ dumpFolder: folder, adminUrl: adminUrl(), previous });

  const copyDump = async (name: string) => {
    const target = join(root, name);

    await cp(dumpFolder, target, { recursive: true });

    return target;
  };

  test("restores the dump into an empty database, and passes", async () => {
    await expect(check(dumpFolder)).resolves.toEqual(manifest);
    expect(await scratchDatabases()).toBe(0);
  });

  /** The message of the rejected restore check, or an empty string when it passes. */
  const failureOf = async (adminUrlValue: string): Promise<string> => {
    try {
      await restoreCheck({ dumpFolder, adminUrl: adminUrlValue });

      return "";
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };

  test("refuses an admin URL that is not a libpq URL before it connects, without quoting it", async () => {
    const message = await failureOf("postgres:MY_SECRET_ADMIN_PW");

    expect(message).toMatch(/postgres:\/\/ or postgresql:\/\//);
    expect(message).not.toContain("SECRET_ADMIN_PW");
  });

  test("refuses an admin URL with a parameter the backup does not support, without quoting it", async () => {
    const url = new URL(adminUrl());

    url.searchParams.set("MY_SECRET_KEY", "1");

    const message = await failureOf(url.toString());

    expect(message).toMatch(/does not support/);
    expect(message).not.toContain("MY_SECRET_KEY");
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
        rowCounts: { ...manifest.rowCounts, "public.lote": 3 },
      }),
    );

    await expect(check(tampered)).rejects.toThrow(/lote/);
    expect(await scratchDatabases()).toBe(0);
  });

  test("refuses counts that fall below the previous backup's", async () => {
    const previous = {
      ...manifest,
      rowCounts: { ...manifest.rowCounts, "public.lote": 3 },
    };

    await expect(check(dumpFolder, previous)).rejects.toThrow(/lote/);
  });

  test("passes when the counts equal or exceed the previous backup's", async () => {
    const previous = { ...manifest, rowCounts: { ...manifest.rowCounts, "public.lote": 1 } };

    await expect(check(dumpFolder, previous)).resolves.toEqual(manifest);
    expect(await scratchDatabases()).toBe(0);
  });

  test("a failed restore names the tool and withholds its message, which can quote a row", async () => {
    const broken = await copyDump("broken-dump");

    await writeFile(join(broken, dumpFileName), "person@example.invalid");
    await writeFile(
      join(broken, manifestFileName),
      JSON.stringify({ ...manifest, checksum: await sha256Of(join(broken, dumpFileName)) }),
    );

    await expect(check(broken)).rejects.toThrow(
      /^pg_restore exited with \d+\. Its message is withheld: it can quote a row\.$/,
    );
    expect(await scratchDatabases()).toBe(0);
  });
});
