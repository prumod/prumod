import pg from "pg";

function databaseUrl() {
  const server = process.env.TEST_DATABASE_URL;
  const name = process.env.PRUMOD_E2E_DATABASE;

  if (!server || !name) throw new Error("Run the browser tests via the PostgreSQL test wrapper.");

  const url = new URL(server);
  url.pathname = "/" + name;

  return url.toString();
}

let pool: pg.Pool | undefined;

export function database() {
  pool ??= new pg.Pool({ connectionString: databaseUrl() });

  return pool;
}

export async function closeDatabase() {
  await pool?.end();
  pool = undefined;
}

export async function runningWorkerQueries() {
  const { rows } = await database().query<{ running: number }>(
    `SELECT COUNT(*)::int AS running FROM pg_stat_activity
      WHERE datname = current_database() AND usename = 'cairn_web' AND state <> 'idle'`,
  );

  return rows[0]?.running;
}

export async function resetDatabase() {
  await database().query(
    'TRUNCATE TABLE assistant_step, assistant_run, conversation_message, conversation, assistant_usage, company_alvara, company, session, account, verification, user_access, "user" RESTART IDENTITY CASCADE',
  );
  await database().query(
    `INSERT INTO company (id, name, morada, location_label, latitude, longitude, radius_km)
     VALUES (gen_random_uuid(), 'Prumod de teste', 'Rua de teste, 1', 'Leiria', 39.7436, -8.8071, 50)`,
  );
}
