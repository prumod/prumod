import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

export const migrationsFolder = fileURLToPath(
  new URL("../../../../packages/db/migrations", import.meta.url),
);

/**
 * The newest folder of packages/db/migrations, read from the folder itself: a new migration needs no
 * edit here. The test reads the folder directly, not through src/migrations.ts, so the expectation
 * does not reuse the code it checks.
 */
export const newestMigration = await (async () => {
  const entries = await readdir(migrationsFolder, { withFileTypes: true });

  const newest = entries
    .filter((entry) => entry.isDirectory() && /^\d{14}_.+$/.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .at(-1);

  if (newest === undefined) throw new Error("packages/db/migrations holds no migration folder.");

  return newest;
})();

/** The password the test wrapper gives the program roles (createTestTemplate.ts). */
const rolePassword = "local-test-only";

export type TestDatabase = {
  readonly name: string;
  /** The database owner's connection, for seeding and checks. */
  readonly ownerUrl: string;
  /** cairn_backup's connection, the role the dump runs as. */
  readonly backupUrl: string;
};

/** Rows per collection table after seedCollection; lote has two, so a count can differ by one. */
export const seededCounts = {
  entidade_adjudicante: 1,
  entidade_designacao: 1,
  concurso: 1,
  anuncio: 1,
  lote: 2,
  recolha: 1,
  recolha_item: 1,
};

function clusterUrl(database: string, role?: { name: string; password: string }): string {
  const value = process.env.TEST_DATABASE_URL;

  if (!value) throw new Error("Run tests via the PostgreSQL test wrapper.");

  const url = new URL(value);

  url.pathname = `/${database}`;

  if (role !== undefined) {
    url.username = role.name;
    url.password = role.password;
  }

  return url.toString();
}

/** The superuser's connection to the maintenance database, which creates and drops test databases. */
export function adminUrl(): string {
  return clusterUrl("postgres");
}

/** Runs one statement on the maintenance database, not on a test database. */
export async function withAdmin<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: adminUrl() });

  await client.connect();

  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** A database cloned from the wrapper's migrated template, so it has every migration and the roles. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const template = process.env.TEST_TEMPLATE_DATABASE;

  if (!template) throw new Error("Run tests via the PostgreSQL test wrapper.");

  const name = `prumod_backup_${randomUUID().replaceAll("-", "")}`;

  await withAdmin((client) =>
    client.query(
      `CREATE DATABASE ${pg.escapeIdentifier(name)} TEMPLATE ${pg.escapeIdentifier(template)}`,
    ),
  );

  return {
    name,
    ownerUrl: clusterUrl(name),
    backupUrl: clusterUrl(name, { name: "cairn_backup", password: rolePassword }),
  };
}

export async function dropDatabase(name: string): Promise<void> {
  await withAdmin((client) =>
    client.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(name)} WITH (FORCE)`),
  );
}

/** Inserts one valid row into each collection table, in foreign-key order. */
export async function seedCollection(url: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });

  await client.connect();

  try {
    await client.query(`
      INSERT INTO entidade_adjudicante (id, nipc, nipc_flag, designacao, designacao_normalizada)
        VALUES ('00000000-0000-4000-8000-000000000001', '500000000', false, 'Câmara de Teste', 'camara de teste');
      INSERT INTO entidade_designacao (entidade_id, designacao, first_seen_on, last_seen_on)
        VALUES ('00000000-0000-4000-8000-000000000001', 'Câmara de Teste', '2026-12-01', '2026-12-01');
      INSERT INTO concurso (id, entidade_id, titulo, texto, publication_date, alterado, intencao_cancelamento, lotes_alterados)
        VALUES ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Obra de teste', 'Texto', '2026-12-01', false, false, false);
      INSERT INTO anuncio (id, concurso_id, fonte, identificacao, publication_date, is_current)
        VALUES ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'dr', 'IdIncm-1', '2026-12-01', true);
      INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, local_anuncio, point_approximate, valor_cents)
        VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002', 1, 'Lote 1', 'localizacaoDesconhecida', NULL, '[]', false, 1500000),
               ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000002', 2, 'Lote 2', 'localizacaoDesconhecida', NULL, '[]', false, NULL);
      INSERT INTO recolha (publication_date, last_outcome, last_run_at, empreitada_anuncios)
        VALUES ('2026-12-01', 'ok', '2026-12-01T10:00:00Z', 1);
      INSERT INTO recolha_item (fonte, identificacao, publication_date, link, status, attempts, first_seen_at, last_attempt_at)
        VALUES ('dr', 'IdIncm-2', '2026-12-01', 'https://example.invalid/a', 'porLer', 0, '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z');
    `);
  } finally {
    await client.end();
  }
}
