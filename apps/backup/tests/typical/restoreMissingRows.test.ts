import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { parseConnection } from "../../src/connection";
import { dumpDatabase } from "../../src/dump";
import { dumpFileName } from "../../src/manifest";
import { runTool } from "../../src/pgTool";
import {
  createEmptyDatabase,
  createTestDatabase,
  dropDatabase,
  seedCollection,
  type TestDatabase,
} from "../support/disposableDatabase";
import { queryRows } from "../support/tables";

const sqlFolder = fileURLToPath(new URL("../../sql/", import.meta.url));

function runPsql(url: string, script: string, folder: string) {
  const { database, environment } = parseConnection(url);

  return runTool(
    "psql",
    ["-X", "-v", "ON_ERROR_STOP=1", "--dbname", database, "-f", join(sqlFolder, script)],
    { environment, cwd: folder },
  );
}

const count = async (url: string, table: string) =>
  (await queryRows<{ n: number }>(url, `SELECT count(*)::int AS n FROM public.${table}`))[0]?.n;

describe("#270 the production restore adds the rows production lacks and keeps the rest", () => {
  let root: string;
  let csvFolder: string;
  let source: TestDatabase;
  let scratch: TestDatabase;
  const databases: TestDatabase[] = [];

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "backup-procedure-"));
    const dumpFolder = join(root, "dump");
    csvFolder = join(root, "csv");

    source = await createTestDatabase();
    await seedCollection(source.ownerUrl);
    await dumpDatabase({
      databaseUrl: source.backupUrl,
      outFolder: dumpFolder,
      date: "2026-12-06",
    });

    scratch = await createEmptyDatabase();
    const target = parseConnection(scratch.ownerUrl);

    await runTool(
      "pg_restore",
      [
        "--no-owner",
        "--no-privileges",
        "--exit-on-error",
        "--dbname",
        target.database,
        join(dumpFolder, dumpFileName),
      ],
      { environment: target.environment },
    );

    await mkdir(csvFolder);
    await runPsql(scratch.ownerUrl, "export-collection.sql", csvFolder);
  });

  afterAll(async () => {
    for (const database of [source, scratch, ...databases]) await dropDatabase(database.name);
    await rm(root, { recursive: true, force: true });
  });

  test("inserts the rows production lacks, keeps the rows it has as they are, and keeps lote_categoria_manual's reference", async () => {
    const production = await createTestDatabase();

    databases.push(production);
    await seedCollection(production.ownerUrl);
    await queryRows(
      production.ownerUrl,
      `DELETE FROM lote WHERE numero = 2;
       UPDATE concurso SET titulo = 'Titulo em producao';
       INSERT INTO recolha_item (fonte, identificacao, publication_date, link, status, attempts, first_seen_at, last_attempt_at)
         VALUES ('dr', 'IdIncm-99', '2026-12-01', 'https://example.invalid/b', 'porLer', 0, '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z');
       INSERT INTO company (id, name, morada, location_label, latitude, longitude)
         VALUES ('00000000-0000-4000-8000-0000000000c1', 'Empresa de teste', 'Rua de teste', 'Leiria', 39.7436, -8.8071);
       INSERT INTO lote_categoria_manual (company_id, lote_id, categoria, set_by_actor)
         VALUES ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-000000000004', '1', 'person');`,
    );

    await runPsql(production.ownerUrl, "insert-missing-rows.sql", csvFolder);

    expect(
      await queryRows<{ numero: number }>(
        production.ownerUrl,
        "SELECT numero FROM public.lote ORDER BY numero",
      ),
    ).toEqual([{ numero: 1 }, { numero: 2 }]);
    expect(
      await queryRows<{ titulo: string }>(
        production.ownerUrl,
        "SELECT titulo FROM public.concurso",
      ),
    ).toEqual([{ titulo: "Titulo em producao" }]);
    expect(await count(production.ownerUrl, "recolha_item")).toBe(2);
    expect(await count(production.ownerUrl, "lote_categoria_manual")).toBe(1);
  });

  test("running the restore twice leaves every table identical to running it once", async () => {
    const production = await createTestDatabase();

    databases.push(production);
    await seedCollection(production.ownerUrl);
    await queryRows(production.ownerUrl, "DELETE FROM lote WHERE numero = 2;");

    const snapshot = () =>
      Promise.all([
        queryRows(production.ownerUrl, "SELECT * FROM public.entidade_adjudicante ORDER BY id"),
        queryRows(
          production.ownerUrl,
          "SELECT * FROM public.entidade_designacao ORDER BY entidade_id, designacao",
        ),
        queryRows(production.ownerUrl, "SELECT * FROM public.concurso ORDER BY id"),
        queryRows(production.ownerUrl, "SELECT * FROM public.anuncio ORDER BY id"),
        queryRows(production.ownerUrl, "SELECT * FROM public.lote ORDER BY id"),
        queryRows(production.ownerUrl, "SELECT * FROM public.recolha ORDER BY publication_date"),
        queryRows(
          production.ownerUrl,
          "SELECT * FROM public.recolha_item ORDER BY fonte, identificacao",
        ),
      ]);

    await runPsql(production.ownerUrl, "insert-missing-rows.sql", csvFolder);
    const afterFirst = await snapshot();

    await runPsql(production.ownerUrl, "insert-missing-rows.sql", csvFolder);
    const afterSecond = await snapshot();

    expect(afterSecond).toEqual(afterFirst);
  });

  test("stops with nothing inserted when production has a different row under a key the backup needs", async () => {
    const conflicting = await createTestDatabase();

    databases.push(conflicting);
    await seedCollection(conflicting.ownerUrl);
    await queryRows(
      conflicting.ownerUrl,
      `DELETE FROM lote WHERE numero = 2;
       INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, local_anuncio, point_approximate, valor_cents)
         VALUES ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000002', 2, 'Outro lote', 'localizacaoDesconhecida', NULL, '[]', false, NULL);`,
    );

    await expect(
      runPsql(conflicting.ownerUrl, "insert-missing-rows.sql", csvFolder),
    ).rejects.toThrow(/Nothing was inserted/);
    expect(
      await queryRows<{ id: string }>(
        conflicting.ownerUrl,
        "SELECT id FROM public.lote ORDER BY id",
      ),
    ).toEqual([
      { id: "00000000-0000-4000-8000-000000000004" },
      { id: "00000000-0000-4000-8000-0000000000a1" },
    ]);
  });

  test("when it stops, commits none of the rows it had inserted into earlier tables, even without psql -1", async () => {
    const conflicting = await createTestDatabase();

    databases.push(conflicting);
    await seedCollection(conflicting.ownerUrl);
    await queryRows(
      conflicting.ownerUrl,
      `DELETE FROM entidade_designacao;
       DELETE FROM lote WHERE numero = 2;
       INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, local_anuncio, point_approximate, valor_cents)
         VALUES ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000002', 2, 'Outro lote', 'localizacaoDesconhecida', NULL, '[]', false, NULL);`,
    );

    await expect(
      runPsql(conflicting.ownerUrl, "insert-missing-rows.sql", csvFolder),
    ).rejects.toThrow(/Nothing was inserted/);
    expect(await count(conflicting.ownerUrl, "entidade_designacao")).toBe(0);
  });
});
