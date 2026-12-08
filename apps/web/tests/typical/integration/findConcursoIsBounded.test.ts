import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import {
  FindConcursoUseCase,
  InMemoryLoteRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
  type PublicLoteReadModel,
} from "../../../src/shared/modules/discovery/discovery.js";
import { nameWords } from "../../../src/shared/modules/discovery/domain/concursoName.js";
import { MAX_CANDIDATES } from "../../../src/shared/modules/discovery/useCases/findConcurso/findConcurso.useCase.js";
import { DrizzleLoteRepository } from "../../../src/shared/modules/discovery/discovery.server.js";
import { createDisposableDatabase } from "../../support/disposableDatabase.js";
import type { DisposableDatabase } from "../../support/disposableDatabase.js";

// Typical test (risk gate S1, design «Limits»: an assistant request stays within the Worker's CPU):
// a common word finds thousands of concursos, and what the search reads must not grow with them.
// 1 000 concursos of 10 lotes each carry «Empreitada» in their title, spaced 0.005° apart, so the
// distance to the company grows with the concurso's number.
//
// No CPU-time budget is asserted: that number awaits the owner. The test bounds the rows read.

const CONCURSOS = 1_000;
const LOTES_PER_CONCURSO = 10;
const NEAREST_LIMIT = 51;
const COMPANY = { latitude: 38, longitude: -9 };

let database: DisposableDatabase;
let lotes: DrizzleLoteRepository;

beforeAll(async () => {
  database = await createDisposableDatabase();

  await database.admin.query(
    `INSERT INTO entidade_adjudicante (id, nipc_flag, designacao, designacao_normalizada)
     VALUES ('00000000-0000-4000-8000-000000000001', true, 'Município de teste', 'municipio de teste')`,
  );
  await database.admin.query(
    `INSERT INTO concurso (id, entidade_id, titulo, texto, publication_date, alterado,
                           intencao_cancelamento, lotes_alterados)
     SELECT ('00000000-0000-4000-8001-' || lpad(n::text, 12, '0'))::uuid,
            '00000000-0000-4000-8000-000000000001',
            'Empreitada de obras n.º ' || n, '', '2026-12-01', false, false, false
       FROM generate_series(1, ${CONCURSOS}) AS n`,
  );
  await database.admin.query(
    `INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, local_anuncio,
                       latitude, longitude, point_approximate)
     SELECT gen_random_uuid(),
            ('00000000-0000-4000-8001-' || lpad(c::text, 12, '0'))::uuid,
            k, 'Obra', 'freguesia', 'x', '{}'::jsonb,
            38 + c * 0.005, -9, false
       FROM generate_series(1, ${CONCURSOS}) AS c, generate_series(1, ${LOTES_PER_CONCURSO}) AS k`,
  );

  lotes = new DrizzleLoteRepository(createDb({ DATABASE_URL: database.urlAs("cairn_web") }));
}, 60_000);

afterAll(async () => {
  await database.close();
});

const concursosOf = (found: readonly PublicLoteReadModel[]) =>
  new Set(found.map((lote) => lote.concurso.id));

describe("the lotes that a title search reads", () => {
  it("are those of the nearest concursos only, however many match (10 000 lotes)", async () => {
    // result verification
    const total = await database.admin.query<{ count: string }>("SELECT count(*) FROM lote");

    expect(Number(total.rows[0]?.count)).toBe(CONCURSOS * LOTES_PER_CONCURSO);

    const found = await lotes.findByTitleWords(nameWords("empreitada"), {
      to: COMPANY,
      limit: NEAREST_LIMIT,
    });

    expect(concursosOf(found).size).toBe(NEAREST_LIMIT);
    expect(found).toHaveLength(NEAREST_LIMIT * LOTES_PER_CONCURSO);

    // The kept concursos are the nearest ones: numbers 1 to 51.
    expect(
      [...concursosOf(found)].map((id) => Number(id.slice(-12))).toSorted((a, b) => a - b),
    ).toEqual(Array.from({ length: NEAREST_LIMIT }, (_, index) => index + 1));
  });

  it("the in-memory repository keeps the same concursos", async () => {
    // result verification
    const memory = new InMemoryLoteRepositorySpy(
      (
        await lotes.findByTitleWords(nameWords("empreitada"), { to: COMPANY, limit: CONCURSOS })
      ).toReversed(),
    );

    const found = await memory.findByTitleWords(nameWords("empreitada"), {
      to: COMPANY,
      limit: 3,
    });

    expect(
      [...concursosOf(found)].map((id) => Number(id.slice(-12))).toSorted((a, b) => a - b),
    ).toEqual([1, 2, 3]);
  });

  it("FindConcursoUseCase returns at most the candidates of each kind and says that it left some out", async () => {
    // result verification
    const places = PlaceCatalogue.caop2025();

    const found = (
      await new FindConcursoUseCase({
        lotes,
        places,
        listLotes: new ListLotesUseCase({
          lotes,
          recolhas: new InMemoryRecolhaRepositorySpy([]),
          places,
        }),
      }).execute(
        {
          company: { id: "00000000-0000-4000-8000-0000000000aa", location: COMPANY, radius: 10 },
          now: new Date("2026-12-02T12:00:00Z"),
        },
        "empreitada",
      )
    ).match({ ok: (value) => value, err: (error: never) => error });

    expect(found.inside).toHaveLength(MAX_CANDIDATES);
    expect(found.outside).toHaveLength(MAX_CANDIDATES);
    expect(found.cut).toBe(true);
  });
});
