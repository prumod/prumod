import pg from "pg";
import type { RowCounts } from "./manifest";

/**
 * Counts the rows of every table on the client's current snapshot, by `schema.table`. The tables come
 * from the database itself, so a new table is counted without an edit here. The queries run one after
 * another: pg does not accept concurrent queries on one client.
 */
export async function countRows(client: pg.Client): Promise<RowCounts> {
  const { rows: tables } = await client.query<{ schema: string; table: string }>(
    `SELECT n.nspname AS schema, c.relname AS table
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind = 'r' AND n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\\_%'
      ORDER BY 1, 2`,
  );

  const counts = await tables.reduce<Promise<ReadonlyArray<readonly [string, number]>>>(
    async (previous, { schema, table }) => [
      ...(await previous),
      [`${schema}.${table}`, await countTable(client, schema, table)] as const,
    ],
    Promise.resolve([]),
  );

  return Object.fromEntries(counts);
}

async function countTable(client: pg.Client, schema: string, table: string): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM ${pg.escapeIdentifier(schema)}.${pg.escapeIdentifier(table)}`,
  );

  const row = rows[0];

  if (row === undefined) throw new Error(`count(*) returned no row for ${schema}.${table}.`);

  return row.n;
}
