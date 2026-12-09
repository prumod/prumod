import { collectionTables } from "./manifest";

/** The preamble entries pg_restore --list writes before the tables of a data-only dump. */
const preamble = /^\d+; \d+ \d+ (?:ENCODING|STDSTRINGS|SEARCHPATH) - /;
const tableData = /^\d+; \d+ \d+ TABLE DATA public (\S+) \S+$/;

/**
 * Checks, from `pg_restore --list` output, that a data-only dump holds the data of the seven collection
 * tables and nothing else. A private table's data, a sequence or any other entry makes the dump unfit
 * to restore, so the restore check stops before it creates a database.
 */
export function assertCollectionDump(toc: string): void {
  const entries = toc
    .split("\n")
    .filter((line) => line.trim() !== "" && !line.startsWith(";") && !preamble.test(line));

  const tables = entries.map((entry) => {
    const match = tableData.exec(entry);

    if (match?.[1] === undefined)
      throw new Error("The dump holds an entry that is not table data.");

    return match[1];
  });

  const collectionNames: ReadonlyArray<string> = collectionTables;
  const outside = tables.filter((table) => !collectionNames.includes(table));

  if (outside.length > 0)
    throw new Error(`The dump holds tables that are not collection tables: ${outside.join(", ")}.`);

  if (new Set(tables).size !== tables.length)
    throw new Error("The dump holds a collection table more than once.");

  const missing = collectionTables.filter((table) => !tables.includes(table));

  if (missing.length > 0)
    throw new Error(`The dump lacks collection tables: ${missing.join(", ")}.`);
}
