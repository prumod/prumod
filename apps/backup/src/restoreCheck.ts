import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";
import { exitWithError, requireEnv, requireOption } from "./cli";
import { parseConnection } from "./connection";
import {
  countsDiffering,
  countsDropped,
  dumpFileName,
  manifestFileName,
  parseManifest,
  sha256Of,
  type Manifest,
  type RowCounts,
} from "./manifest";
import { runTool } from "./pgTool";
import { countRows } from "./rowCounts";

export type RestoreCheckOptions = {
  /** The folder with database.dump and manifest.json. */
  dumpFolder: string;
  /** A connection that may create and drop databases, such as the CI service container's superuser. */
  adminUrl: string;
  /** The previous backup's manifest: no collection table's count may fall below its count. */
  previous?: Manifest;
  pgRestore?: string;
};

/**
 * Restores the dump into a new, empty database. It passes only when the checksum, the restored row
 * counts of every table and the previous backup's counts agree. The scratch database is dropped in
 * every case. The dump holds personal data and the job's log is public, so no error quotes a row.
 */
export async function restoreCheck(options: RestoreCheckOptions): Promise<Manifest> {
  const { dumpFolder, adminUrl, previous, pgRestore = "pg_restore" } = options;

  // Refuses a malformed admin URL before anything connects, as dumpDatabase does.
  parseConnection(adminUrl);

  const manifest = parseManifest(await readFile(join(dumpFolder, manifestFileName), "utf8"));

  const dumpPath = join(dumpFolder, dumpFileName);

  if ((await sha256Of(dumpPath)) !== manifest.checksum)
    throw new Error("The dump's checksum does not match its manifest.");

  const dropped =
    previous === undefined ? [] : countsDropped(previous.rowCounts, manifest.rowCounts);

  if (dropped.length > 0)
    throw new Error(`The row counts fell below the previous backup: ${dropped.join(", ")}.`);

  const admin = new pg.Client({ connectionString: adminUrl });

  await admin.connect();

  const database = `restore_check_${randomUUID().replaceAll("-", "")}`;

  try {
    await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(database)} TEMPLATE template0`);

    const url = databaseUrl(adminUrl, database);
    const scratch = parseConnection(url);

    await runTool(
      pgRestore,
      ["--no-owner", "--no-privileges", "--exit-on-error", "--dbname", scratch.database, dumpPath],
      { environment: scratch.environment, withholdMessage: true },
    );

    const restored = await countTables(url);
    const differing = countsDiffering(manifest.rowCounts, restored);

    if (differing.length > 0)
      throw new Error(
        `The restored row counts differ from the manifest: ${differing
          .map(
            (table) =>
              `${table} (manifest ${manifest.rowCounts[table] ?? "none"}, restored ${restored[table] ?? "none"})`,
          )
          .join("; ")}.`,
      );

    return manifest;
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(database)} WITH (FORCE)`);
    await admin.end();
  }
}

function databaseUrl(base: string, database: string): string {
  const url = new URL(base);

  url.pathname = `/${database}`;

  return url.toString();
}

async function countTables(url: string): Promise<RowCounts> {
  const client = new pg.Client({ connectionString: url });

  await client.connect();

  try {
    return await countRows(client);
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
        previous: { type: "string" },
      },
    });

    const previous =
      values.previous === undefined
        ? undefined
        : parseManifest(await readFile(values.previous, "utf8"));

    const manifest = await restoreCheck({
      dumpFolder: requireOption(values.dump, "--dump"),
      adminUrl: requireEnv("RESTORE_ADMIN_URL"),
      previous,
    });

    console.log(`Restore check passed: ${manifest.date}.`);
  } catch (error) {
    exitWithError(error instanceof Error ? error.message : "The restore check failed.");
  }
}
