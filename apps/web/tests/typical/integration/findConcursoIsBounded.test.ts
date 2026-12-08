import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import {
  FindConcursoUseCase,
  InMemoryLoteRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
  MAX_CANDIDATES,
  MAX_LOTES_PER_CONCURSO,
  nameWords,
  type PublicLoteReadModel,
} from "../../../src/shared/modules/discovery/discovery.js";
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
const GIANT_LOTES = 10_000;

const NEAREST = {
  to: COMPANY,
  radiusKm: 10,
  insideDistritos: [],
  limit: NEAREST_LIMIT,
  lotesPerConcurso: MAX_LOTES_PER_CONCURSO,
};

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

  // One concurso with 10 000 lotes, the nearest of them 0.5 km from the company.
  await database.admin.query(
    `INSERT INTO concurso (id, entidade_id, titulo, texto, publication_date, alterado,
                           intencao_cancelamento, lotes_alterados)
     VALUES ('00000000-0000-4000-8002-000000000001', '00000000-0000-4000-8000-000000000001',
             'Zeta gigante', '', '2026-12-01', false, false, false)`,
  );
  await database.admin.query(
    `INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, local_anuncio,
                       latitude, longitude, point_approximate)
     SELECT gen_random_uuid(), '00000000-0000-4000-8002-000000000001', k, 'Obra',
            'freguesia', 'x', '{}'::jsonb, 38 + k * 0.0001, -9, false
       FROM generate_series(1, ${GIANT_LOTES}) AS k`,
  );

  // 60 concursos 20 km and more from the company, outside its radius of 10 km, and one concurso
  // for the whole country, which has no point and is inside.
  await database.admin.query(
    `INSERT INTO concurso (id, entidade_id, titulo, texto, publication_date, alterado,
                           intencao_cancelamento, lotes_alterados)
     SELECT ('00000000-0000-4000-8003-' || lpad(n::text, 12, '0'))::uuid,
            '00000000-0000-4000-8000-000000000001',
            CASE WHEN n = 0 THEN 'Alfa nacional' ELSE 'Alfa obras n.º ' || n END,
            '', '2026-12-01', false, false, false
       FROM generate_series(0, 60) AS n`,
  );
  await database.admin.query(
    `INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, local_anuncio,
                       latitude, longitude, point_approximate)
     SELECT gen_random_uuid(),
            ('00000000-0000-4000-8003-' || lpad(n::text, 12, '0'))::uuid,
            1, 'Obra',
            CASE WHEN n = 0 THEN 'todoPais' ELSE 'freguesia' END,
            CASE WHEN n = 0 THEN 'pais:todo' ELSE 'x' END,
            '{}'::jsonb,
            CASE WHEN n = 0 THEN NULL ELSE 38.2 + n * 0.001 END,
            CASE WHEN n = 0 THEN NULL ELSE -9 END,
            false
       FROM generate_series(0, 60) AS n`,
  );

  lotes = new DrizzleLoteRepository(createDb({ DATABASE_URL: database.urlAs("cairn_web") }));
}, 60_000);

afterAll(async () => {
  await database.close();
});

function findConcurso(name: string) {
  const places = PlaceCatalogue.caop2025();

  return new FindConcursoUseCase({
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
    name,
  );
}

const concursosOf = (found: readonly PublicLoteReadModel[]) =>
  new Set(found.map((lote) => lote.concurso.id));

describe("the lotes that a title search reads", () => {
  it("are those of the nearest concursos only, however many match (10 000 lotes)", async () => {
    // result verification
    const total = await database.admin.query<{ count: string }>("SELECT count(*) FROM lote");

    expect(Number(total.rows[0]?.count)).toBeGreaterThanOrEqual(CONCURSOS * LOTES_PER_CONCURSO);

    const { lotes: found } = await lotes.findByTitleWords(nameWords("empreitada"), NEAREST);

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
        await lotes.findByTitleWords(nameWords("empreitada"), {
          ...NEAREST,
          limit: CONCURSOS,
          lotesPerConcurso: LOTES_PER_CONCURSO,
        })
      ).lotes.toReversed(),
    );

    const { lotes: found } = await memory.findByTitleWords(nameWords("empreitada"), {
      ...NEAREST,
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

  it("are the nearest lotes of a concurso with 10 000 lotes, and the count of those it left unread", async () => {
    // result verification
    const { lotes: found, omittedLotes } = await lotes.findByTitleWords(nameWords("zeta"), NEAREST);

    expect(found).toHaveLength(MAX_LOTES_PER_CONCURSO);
    expect(omittedLotes).toBe(GIANT_LOTES - MAX_LOTES_PER_CONCURSO);
    expect(found.map((lote) => lote.numero).toSorted((a, b) => a - b)).toEqual(
      Array.from({ length: MAX_LOTES_PER_CONCURSO }, (_, index) => index + 1),
    );
  });

  it("FindConcursoUseCase answers a concurso with 10 000 lotes from the lotes it read", async () => {
    // result verification
    const found = (await findConcurso("zeta")).match({
      ok: (value) => value,
      err: (error: never) => error,
    });

    expect(found.inside).toMatchObject([{ titulo: "Zeta gigante", distanceKm: 0 }]);
    expect(found.omittedLotes).toBe(GIANT_LOTES - MAX_LOTES_PER_CONCURSO);
  });

  it("rank a concurso inside the radius before 51 nearer ones outside it, one with no point too (risk review 7)", async () => {
    // result verification
    const found = (await findConcurso("alfa")).match({
      ok: (value) => value,
      err: (error: never) => error,
    });

    expect(found.inside.map((candidate) => candidate.titulo)).toEqual(["Alfa nacional"]);
    expect(found.outside).toHaveLength(MAX_CANDIDATES);
  });
});
