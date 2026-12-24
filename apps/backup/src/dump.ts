import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";
import { countCollection } from "./collectionCounts";
import { defaultMigrationsFolder, exitWithError, requireEnv, requireOption, todayUtc } from "./cli";
import { parseConnection, type Connection } from "./connection";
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
  databaseUrl: string;
  migrationsFolder: string;
  outFolder: string;
  date: string;
  pgDump?: string;
  storageLimitBytes?: number;
};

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
