import { cp, mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";

const migrationFolderName = /^\d{14}_.+$/;

/**
 * The migration folders of a Drizzle 1.0 history (one folder per migration, no journal), in the
 * order the migrator applies them: by name.
 */
export async function migrationFolders(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isDirectory() && migrationFolderName.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

/** The newest migration folder: the one a dump's manifest records. */
export async function lastMigration(folder: string): Promise<string> {
  const newest = (await migrationFolders(folder)).at(-1);

  if (newest === undefined) throw new Error("The migrations folder holds no migration.");

  return newest;
}

/**
 * Copies the folders up to and including `last` into `destination`. Drizzle has no "migrate up
 * to", so the restore check migrates a folder that holds only these. Returns the copied names.
 */
export async function copyMigrationsUpTo(
  folder: string,
  last: string,
  destination: string,
): Promise<string[]> {
  const names = await migrationFolders(folder);

  if (!names.includes(last)) throw new Error(`The migrations folder does not hold ${last}.`);

  const upTo = names.filter((name) => name <= last);

  await mkdir(destination, { recursive: true });
  await Promise.all(
    upTo.map((name) => cp(join(folder, name), join(destination, name), { recursive: true })),
  );

  return upTo;
}
