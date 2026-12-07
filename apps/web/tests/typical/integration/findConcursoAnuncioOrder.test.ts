import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "@prumod/db";
import { DrizzleLoteRepository } from "../../../src/shared/modules/discovery/discovery.server.js";
import { createDisposableDatabase } from "../../support/disposableDatabase.js";
import type { DisposableDatabase } from "../../support/disposableDatabase.js";

// Typical test: the consulta lists a concurso's anúncios oldest first, comparing the IdIncm as a
// number, as the collector reads them back: 99999 comes before 100000, though not as text.

let database: DisposableDatabase;

beforeEach(async () => {
  database = await createDisposableDatabase();
});

afterEach(async () => {
  await database.close();
});

describe("DrizzleLoteRepository.findConcurso", () => {
  it("lists the anúncios of one day by the IdIncm as a number", async () => {
    // result verification
    const entidade = "00000000-0000-4000-8000-000000000001";
    const concurso = "00000000-0000-4000-8000-000000000002";
    const original = "00000000-0000-4000-8000-000000000003";
    const alteracao = "00000000-0000-4000-8000-000000000004";

    await database.admin.query(
      `INSERT INTO entidade_adjudicante (id, nipc_flag, designacao, designacao_normalizada)
       VALUES ($1, true, 'Município de teste', 'municipio de teste')`,
      [entidade],
    );
    await database.admin.query(
      `INSERT INTO concurso (id, entidade_id, titulo, texto, publication_date, alterado,
                             intencao_cancelamento, lotes_alterados)
       VALUES ($1, $2, 'Obra', '', '2026-12-01', true, false, false)`,
      [concurso, entidade],
    );

    // The 10-digit IdIncm sorts first as text, and is the later anúncio (the original goes in first
    // only because the alteração's foreign key needs it).
    for (const [id, identificacao, numero, altera, current] of [
      [original, "419999999", "99999/2026", null, false],
      [alteracao, "4199100000", "100000/2026", original, true],
    ] as const)
      await database.admin.query(
        `INSERT INTO anuncio (id, concurso_id, fonte, identificacao, numero, publication_date, link,
                              collected_at, alters_anuncio_id, motivo, is_current)
         VALUES ($1, $2, 'dr', $3, $4, '2026-12-01', 'https://files.diariodarepublica.pt/x.pdf', now(),
                 $5, $6, $7)`,
        [
          id,
          concurso,
          identificacao,
          numero,
          altera,
          altera === null ? null : "Retificação",
          current,
        ],
      );

    const found = await new DrizzleLoteRepository(
      createDb({ DATABASE_URL: database.urlAs("cairn_web") }),
    ).findConcurso("00000000-0000-4000-8000-0000000000aa", concurso);

    expect(found?.concurso.anuncios.map((anuncio) => anuncio.numero)).toEqual([
      "99999/2026",
      "100000/2026",
    ]);
  });
});
