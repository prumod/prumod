import pg from "pg";
import { collectionTables } from "../../src/manifest";

/**
 * The public tables the backup never dumps: the web app's, the assistant's, the collector's own
 * bookkeeping (feed_cursor, cpv_table_state). The collector's grants test lists every table's owner;
 * this list is the backup's side of that classification.
 */
export const privateTables = [
  "account",
  "assistant_preference",
  "assistant_run",
  "assistant_step",
  "assistant_usage",
  "company",
  "company_alvara",
  "context_item",
  "context_item_target",
  "conversation",
  "conversation_message",
  "conversation_summary",
  "cpv_table_state",
  "feed_cursor",
  "lote_categoria_manual",
  "session",
  "user",
  "user_access",
  "verification",
  "request_rate_limit",
] as const;

/** The public tables that neither the collection tables nor the private tables name. */
export function unclassifiedTables(publicTables: readonly string[]): string[] {
  const known = new Set<string>([...collectionTables, ...privateTables]);

  return publicTables.filter((table) => !known.has(table));
}

/** Runs one query on a fresh connection and returns its rows. */
export async function queryRows<T extends pg.QueryResultRow>(
  url: string,
  sql: string,
): Promise<T[]> {
  const client = new pg.Client({ connectionString: url });

  await client.connect();

  try {
    const { rows } = await client.query<T>(sql);

    return rows;
  } finally {
    await client.end();
  }
}

/** The names of the public tables, sorted. */
export async function publicTablesOf(url: string): Promise<string[]> {
  const rows = await queryRows<{ table: string }>(
    url,
    "SELECT tablename AS table FROM pg_tables WHERE schemaname = 'public' ORDER BY 1",
  );

  return rows.map((row) => row.table);
}

/** The public tables on which the role holds SELECT, sorted. */
export async function tablesReadableBy(url: string, role: string): Promise<string[]> {
  const rows = await queryRows<{ table: string }>(
    url,
    `SELECT c.relname AS table
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       CROSS JOIN LATERAL aclexplode(c.relacl) a
       JOIN pg_roles r ON r.oid = a.grantee
      WHERE n.nspname = 'public' AND c.relkind = 'r'
        AND r.rolname = ${pg.escapeLiteral(role)} AND a.privilege_type = 'SELECT'
      ORDER BY 1`,
  );

  return rows.map((row) => row.table);
}
