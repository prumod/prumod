import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";
import { exitWithError, requireEnv, requireOption, todayUtc } from "./cli";
import { parseConnection, type Connection } from "./connection";
import {
  dumpFileName,
  manifestFileName,
  manifestSchema,
  sha256Of,
  type Manifest,
  type RowCounts,
} from "./manifest";
import { runTool } from "./pgTool";
import { countRows } from "./rowCounts";
import { assertWithinStorageLimit, storageLimitBytes } from "./storage";

export type DumpOptions = {
  /** cairn_backup's connection string. It is never printed. */
  databaseUrl: string;
  outFolder: string;
  /** The backup day, YYYY-MM-DD. */
  date: string;
  /** The pg_dump client; its major version must be at least the server's. */
  pgDump?: string;
  /** The database size above which the run fails before it dumps anything. Defaults to 400 MB. */
  storageLimitBytes?: number;
};

/**
 * Dumps the whole database, structure and data, through the connection's role. The row counts and the
 * dump come from one snapshot, so the manifest describes the rows in the dump even while programs write.
 * pg_dump fails on a table the role cannot read, so a table without its grant stops the backup.
 * A database above the storage limit fails the run before it dumps anything.
 */
export async function dumpDatabase(options: DumpOptions): Promise<Manifest> {
  const {
    databaseUrl,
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
  const client = new pg.Client({ connectionString: databaseUrl });

  await client.connect();

  try {
    await assertWithinStorageLimit(client, limitBytes);
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");

    const { rows } = await client.query<{ snapshot: string }>(
      "SELECT pg_export_snapshot() AS snapshot",
    );

    const snapshot = rows[0]?.snapshot;

    if (snapshot === undefined) throw new Error("pg_export_snapshot returned no snapshot.");

    const rowCounts = await countRows(client);

    await runTool(
      pgDump,
      [
        "--format=custom",
        "--no-owner",
        "--no-privileges",
        `--snapshot=${snapshot}`,
        "--file",
        dumpPath,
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
        date: { type: "string" },
      },
    });

    const manifest = await dumpDatabase({
      databaseUrl: requireEnv("BACKUP_DATABASE_URL"),
      outFolder: requireOption(values.out, "--out"),
      date: values.date ?? todayUtc(),
    });

    console.log(JSON.stringify(manifest));
  } catch (error) {
    exitWithError(error instanceof Error ? error.message : "The dump failed.");
  }
}
