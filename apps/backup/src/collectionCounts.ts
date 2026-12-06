import type pg from "pg";
import { collectionTables, type CollectionTable, type RowCounts } from "./manifest";

type CountedTable = readonly [CollectionTable, number];

async function countTable(client: pg.Client, table: CollectionTable): Promise<CountedTable> {
  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM public.${table}`,
  );

  const row = rows[0];

  if (row === undefined) throw new Error(`count(*) returned no row for ${table}.`);

  return [table, row.n];
}

/**
 * Counts the rows of each collection table on the client's current snapshot. The queries run one after
 * another: pg does not accept concurrent queries on one client.
 */
export async function countCollection(client: pg.Client): Promise<RowCounts> {
  const counts = await collectionTables.reduce<Promise<CountedTable[]>>(
    async (previous, table) => [...(await previous), await countTable(client, table)],
    Promise.resolve([]),
  );

  // SAFETY: Object.fromEntries types the keys as strings; the reduce above yields exactly the collection tables.
  return Object.fromEntries(counts) as RowCounts;
}
