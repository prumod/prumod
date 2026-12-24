import pg from "pg";
import { collectionTables } from "../../src/manifest";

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
] as const;

export function unclassifiedTables(publicTables: readonly string[]): string[] {
  const known = new Set<string>([...collectionTables, ...privateTables]);

  return publicTables.filter((table) => !known.has(table));
}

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

export async function publicTablesOf(url: string): Promise<string[]> {
  const rows = await queryRows<{ table: string }>(
    url,
    "SELECT tablename AS table FROM pg_tables WHERE schemaname = 'public' ORDER BY 1",
  );

  return rows.map((row) => row.table);
}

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
