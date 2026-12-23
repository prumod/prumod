import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { countCollection } from "./collectionCounts";
import { defaultMigrationsFolder, exitWithError, requireEnv, requireOption } from "./cli";
import { clientSettings, parseConnection } from "./connection";
import {
  collectionTables,
  countsDropped,
  dumpFileName,
  manifestFileName,
  parseManifest,
  sha256Of,
  type Manifest,
  type RowCounts,
} from "./manifest";
import { copyMigrationsUpTo } from "./migrations";
import { runTool } from "./pgTool";
import { assertCollectionDump } from "./tableOfContents";

export type RestoreCheckOptions = {
  /** The folder with collection.dump and manifest.json. */
  dumpFolder: string;
  /** The checked-out migrations folder, copied up to the manifest's last migration. */
  migrationsFolder: string;
  /** A connection that may create and drop databases, such as the CI service container's superuser. */
  adminUrl: string;
  /** The previous backup's manifest: no table count may fall below its count. */
  previous?: Manifest;
  pgRestore?: string;
};

export type RestoreCheckOutcome = {
  manifest: Manifest;
  /** The migration folders the scratch database was migrated with; the last one is the manifest's. */
  migrations: string[];
};

/**
 * Restores the dump into a fresh database migrated to the manifest's last migration. It passes only when
 * the checksum, the restored row counts and the previous backup's counts agree. The scratch database
 * is dropped in every case.
 */
export async function restoreCheck(options: RestoreCheckOptions): Promise<RestoreCheckOutcome> {
  const { dumpFolder, migrationsFolder, adminUrl, previous, pgRestore = "pg_restore" } = options;

  // Refuses a malformed admin URL before anything connects, as dumpCollection does.
  parseConnection(adminUrl);

  const manifest = parseManifest(await readFile(join(dumpFolder, manifestFileName), "utf8"));

  const dumpPath = join(dumpFolder, dumpFileName);

  if ((await sha256Of(dumpPath)) !== manifest.checksum)
    throw new Error("The dump's checksum does not match its manifest.");

  assertCollectionDump(await runTool(pgRestore, ["--list", dumpPath]));

  const admin = new pg.Client(clientSettings(adminUrl));

  await admin.connect();

  const database = `restore_check_${randomUUID().replaceAll("-", "")}`;
  const scratch = await mkdtemp(join(tmpdir(), "backup-restore-check-"));

  try {
    await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(database)}`);

    const url = databaseUrl(adminUrl, database);
    const migrationsCopy = join(scratch, "migrations");

    const migrations = await copyMigrationsUpTo(
      migrationsFolder,
      manifest.lastMigration,
      migrationsCopy,
    );

    await migrateTo(url, migrationsCopy);

    const scratchConnection = parseConnection(url);

    await runTool(
      pgRestore,
      [
        "--data-only",
        "--no-owner",
        "--exit-on-error",
        "--dbname",
        scratchConnection.database,
        dumpPath,
      ],
      { environment: scratchConnection.environment },
    );

    const restored = await countTables(url);

    const mismatched = collectionTables.filter(
      (table) => restored[table] !== manifest.rowCounts[table],
    );

    if (mismatched.length > 0)
      throw new Error(
        `The restored row counts differ from the manifest: ${mismatched
          .map(
            (table) =>
              `${table} (manifest ${manifest.rowCounts[table]}, restored ${restored[table]})`,
          )
          .join("; ")}.`,
      );

    const dropped =
      previous === undefined ? [] : countsDropped(previous.rowCounts, manifest.rowCounts);

    if (dropped.length > 0)
      throw new Error(`The row counts fell below the previous backup: ${dropped.join(", ")}.`);

    return { manifest, migrations };
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(database)} WITH (FORCE)`);
    await admin.end();
    await rm(scratch, { recursive: true, force: true });
  }
}

function databaseUrl(base: string, database: string): string {
  const url = new URL(base);

  url.pathname = `/${database}`;

  return url.toString();
}

async function migrateTo(url: string, migrationsFolder: string): Promise<void> {
  const db = drizzle({ connection: clientSettings(url) });

  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await db.$client.end();
  }
}

async function countTables(url: string): Promise<RowCounts> {
  const client = new pg.Client(clientSettings(url));

  await client.connect();

  try {
    return await countCollection(client);
  } finally {
    await client.end();
  }
}

if (import.meta.main) {
  try {
    const { values } = parseArgs({
      args: process.argv.slice(2),
      options: {
        dump: { type: "string" },
        migrations: { type: "string" },
        previous: { type: "string" },
      },
    });

    const previous =
      values.previous === undefined
        ? undefined
        : parseManifest(await readFile(values.previous, "utf8"));

    const result = await restoreCheck({
      dumpFolder: requireOption(values.dump, "--dump"),
      migrationsFolder: values.migrations ?? defaultMigrationsFolder,
      adminUrl: requireEnv("RESTORE_ADMIN_URL"),
      previous,
    });

    console.log(
      `Restore check passed: ${result.manifest.date}, migrated to ${result.manifest.lastMigration}.`,
    );
  } catch (error) {
    exitWithError(error instanceof Error ? error.message : "The restore check failed.");
  }
}
