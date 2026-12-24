import pg from "pg";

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
