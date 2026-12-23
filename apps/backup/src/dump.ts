import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";
import { countCollection } from "./collectionCounts";
import { defaultMigrationsFolder, exitWithError, requireEnv, requireOption, todayUtc } from "./cli";
import { clientSettings, parseConnection, type Connection } from "./connection";
import {
  collectionTables,
  dumpFileName,
  manifestFileName,
  manifestSchema,
  sha256Of,
  type Manifest,
  type RowCounts,
} from "./manifest";
import { lastMigration } from "./migrations";
import { runTool } from "./pgTool";
import { assertWithinStorageLimit, storageLimitBytes } from "./storage";

export type DumpOptions = {
  /** cairn_backup's connection string. It is never printed. */
  databaseUrl: string;
  /** The checked-out migrations folder; its newest folder becomes the manifest's lastMigration. */
  migrationsFolder: string;
  outFolder: string;
  /** The backup day, YYYY-MM-DD. */
  date: string;
  /** The pg_dump client; its major version must be at least the server's. */
  pgDump?: string;
  /** The database size above which the run fails before it dumps anything. Defaults to 400 MB. */
  storageLimitBytes?: number;
};

/**
 * Dumps the collection tables, data only, through the connection's role. The row counts and the dump
 * come from one snapshot, so the manifest describes the rows in the dump even while the collector writes.
 * A database above the storage limit fails the run before it dumps anything.
 */
export async function dumpCollection(options: DumpOptions): Promise<Manifest> {
  const {
    databaseUrl,
    migrationsFolder,
    outFolder,
    date,
    pgDump = "pg_dump",
    storageLimitBytes: limitBytes = storageLimitBytes,
  } = options;

  const dumpPath = join(outFolder, dumpFileName);
  // Refuses a malformed URL before anything connects or runs.
  const connection = parseConnection(databaseUrl);

  await mkdir(outFolder, { recursive: true });

  const rowCounts = await dumpInSnapshot(databaseUrl, connection, pgDump, dumpPath, limitBytes);

  const manifest = manifestSchema.parse({
    date,
    lastMigration: await lastMigration(migrationsFolder),
    rowCounts,
    checksum: await sha256Of(dumpPath),
  });

  await writeFile(join(outFolder, manifestFileName), `${JSON.stringify(manifest, null, 2)}\n`);

  return manifest;
}

async function dumpInSnapshot(
  databaseUrl: string,
  connection: Connection,
  pgDump: string,
  dumpPath: string,
  limitBytes: number,
): Promise<RowCounts> {
  const client = new pg.Client(clientSettings(databaseUrl));

  await client.connect();

  try {
    await assertWithinStorageLimit(client, limitBytes);
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");

    const { rows } = await client.query<{ snapshot: string }>(
      "SELECT pg_export_snapshot() AS snapshot",
    );

    const snapshot = rows[0]?.snapshot;

    if (snapshot === undefined) throw new Error("pg_export_snapshot returned no snapshot.");

    const rowCounts = await countCollection(client);

    await runTool(
      pgDump,
      [
        "--data-only",
        "--format=custom",
        "--no-owner",
        `--snapshot=${snapshot}`,
        "--file",
        dumpPath,
        ...collectionTables.flatMap((table) => ["-t", `public.${table}`]),
        "--dbname",
        connection.database,
      ],
      { environment: connection.environment },
    );

    await client.query("COMMIT");

    return rowCounts;
  } finally {
    // Ending the client rolls back an open transaction, such as one that pg_dump failed inside.
    await client.end();
  }
}

if (import.meta.main) {
  try {
    const { values } = parseArgs({
      args: process.argv.slice(2),
      options: {
        out: { type: "string" },
        migrations: { type: "string" },
        date: { type: "string" },
      },
    });

    const manifest = await dumpCollection({
      databaseUrl: requireEnv("BACKUP_DATABASE_URL"),
      migrationsFolder: values.migrations ?? defaultMigrationsFolder,
      outFolder: requireOption(values.out, "--out"),
      date: values.date ?? todayUtc(),
    });

    console.log(JSON.stringify(manifest));
  } catch (error) {
    exitWithError(error instanceof Error ? error.message : "The dump failed.");
  }
}
