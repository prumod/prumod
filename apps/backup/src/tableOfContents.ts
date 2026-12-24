import { collectionTables } from "./manifest";

const preamble = /^\d+; \d+ \d+ (?:ENCODING|STDSTRINGS|SEARCHPATH) - /;
const tableData = /^\d+; \d+ \d+ TABLE DATA public (\S+) \S+$/;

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
