import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { z } from "zod";
import { PlaceCatalogue } from "@prumod/shared/places";
import {
  Alvara,
  Company,
  CompanyLocation,
  SearchRadius,
} from "../../../src/shared/modules/company/company.js";
import { ModelInput } from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
  defaultSearch,
  presentListingSummary,
  type DiscoverySearch,
} from "../../../src/shared/modules/discovery/discovery.js";
import { DrizzleLoteRepository } from "../../../src/shared/modules/discovery/discovery.server.js";
import { createDisposableDatabase } from "../../support/disposableDatabase.js";
import type { DisposableDatabase } from "../../support/disposableDatabase.js";

// Typical test (risk gate 3, should-fix 7; design «Limits»): the listing summary of the turn block
// reads every lote of each of its first 10 concursos, so one large concurso, or a wide listing,
// could use the turn's allowance before any tool call. The summary caps the lotes it carries and
// says how many it left out. No CPU-time budget is asserted: that number awaits the owner.
//
// One concurso holds 2 000 lotes, and 400 concursos of 20 lotes make a wide listing of 8 000 more:
// 10 000 lotes in all, within 10 km of the company.

const BIG_LOTES = 2_000;
const WIDE_CONCURSOS = 400;
const LOTES_PER_WIDE_CONCURSO = 20;
const TOTAL_LOTES = BIG_LOTES + WIDE_CONCURSOS * LOTES_PER_WIDE_CONCURSO;
const COMPANY = { latitude: 38, longitude: -9 };

/** The most the summary may carry: 10 concursos, 24 lotes in all, a few hundred bytes for each. */
const MAX_SUMMARY_CHARS = 60_000;
const MAX_SUMMARY_LOTES = 24;

let database: DisposableDatabase;
let lotes: DrizzleLoteRepository;

beforeAll(async () => {
  database = await createDisposableDatabase();

  await database.admin.query(
    `INSERT INTO entidade_adjudicante (id, nipc_flag, designacao, designacao_normalizada)
     VALUES ('00000000-0000-4000-8000-000000000001', true, 'Município de teste', 'municipio de teste')`,
  );
  await database.admin.query(
    `INSERT INTO concurso (id, entidade_id, titulo, texto, publication_date, deadline, alterado,
                           intencao_cancelamento, lotes_alterados)
     SELECT ('00000000-0000-4000-8001-' || lpad(n::text, 12, '0'))::uuid,
            '00000000-0000-4000-8000-000000000001',
            'Empreitada n.º ' || n || ' ' || repeat('de requalificação ', 8), '', CASE WHEN n = 0 THEN '2026-10-01'::date ELSE '2026-11-01'::date + (n % 28) END, '2027-06-01', false, false, false
       FROM generate_series(0, ${WIDE_CONCURSOS}) AS n`,
  );
  await database.admin.query(
    `INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, local_anuncio,
                       latitude, longitude, point_approximate)
     SELECT gen_random_uuid(),
            ('00000000-0000-4000-8001-' || lpad(c::text, 12, '0'))::uuid,
            k, 'Obra ' || k || ' ' || repeat('de requalificação ', 12), 'freguesia', 'x', '{}'::jsonb,
            38 + c * 0.0001, -9, false
       FROM (SELECT 0 AS c, ${BIG_LOTES} AS lotes
             UNION ALL SELECT n, ${LOTES_PER_WIDE_CONCURSO} FROM generate_series(1, ${WIDE_CONCURSOS}) AS n) AS each_concurso,
            generate_series(1, each_concurso.lotes) AS k`,
  );

  lotes = new DrizzleLoteRepository(createDb({ DATABASE_URL: database.urlAs("cairn_web") }));
}, 60_000);

afterAll(async () => {
  await database.close();
});

const places = PlaceCatalogue.caop2025();

const company = new Company(
  randomUUID(),
  "Prumod de teste",
  "Rua de teste, 1",
  CompanyLocation.make({ label: "Leiria", ...COMPANY }),
  SearchRadius.make(10),
  Alvara.empty(),
);

async function listing(search: DiscoverySearch) {
  const list = await new ListLotesUseCase({
    lotes,
    recolhas: new InMemoryRecolhaRepositorySpy([]),
    places,
  }).execute({ company, now: new Date("2026-12-02T12:00:00Z") }, search);

  return list.match({ ok: (value) => value, err: (error: never) => error });
}

const summarySchema = z.object({
  concursos: z.array(z.object({ lotes: z.array(z.unknown()), lotesNotShown: z.number() })),
});

const shownLotes = (summary: ReturnType<typeof presentListingSummary>) =>
  summarySchema
    .parse(summary)
    .concursos.reduce((total, concurso) => total + concurso.lotes.length, 0);

describe("the listing summary of the turn block", () => {
  it("carries a bounded number of lotes of one concurso that holds thousands", async () => {
    // The big concurso is the only one published in October.
    const list = await listing({
      ...defaultSearch,
      estado: [],
      publicationDate: { to: "2026-10-31" },
    });

    const summary = presentListingSummary(list, company.radius);

    // result verification: the totals stay true; the lotes shown are capped
    expect(summary.totalConcursos).toBe(1);
    expect(summary.totalLotes).toBe(BIG_LOTES);
    expect(shownLotes(summary)).toBeLessThanOrEqual(5);
    expect(summary.omittedLotes).toBe(BIG_LOTES - shownLotes(summary));
    expect(summary.concursos).toMatchObject([{ lotesNotShown: BIG_LOTES - shownLotes(summary) }]);
    expect(JSON.stringify(summary).length).toBeLessThan(MAX_SUMMARY_CHARS);
  });

  it("says how many lotes it left out, so the model can read it", async () => {
    const list = await listing({ ...defaultSearch, estado: [] });

    const summary = presentListingSummary(list, company.radius);

    // result verification
    expect(shownLotes(summary)).toBeLessThanOrEqual(MAX_SUMMARY_LOTES);
    expect(summary.omittedLotes).toBe(TOTAL_LOTES - shownLotes(summary));
    expect(summary.note).toBe(
      `e mais ${TOTAL_LOTES - shownLotes(summary)} lotes não mostrados; restrinja a pesquisa para os ver`,
    );
  });

  it("stays bounded for a wide listing under distinct search keys", async () => {
    const searches = [
      { publicationDate: { from: "2026-11-01" } },
      { publicationDate: { from: "2026-11-05" } },
      { publicationDate: { from: "2026-11-10", to: "2026-11-30" } },
      { publicationDate: { to: "2026-11-20" } },
      { deadline: { from: "2026-12-10" } },
    ].map((narrowing): DiscoverySearch => ({ ...defaultSearch, estado: [], ...narrowing }));

    const summaries = await Promise.all(
      searches.map(async (search) => presentListingSummary(await listing(search), company.radius)),
    );

    // result verification: every summary is bounded, whatever the narrowing read
    for (const summary of summaries) {
      expect(shownLotes(summary)).toBeLessThanOrEqual(MAX_SUMMARY_LOTES);
      expect(JSON.stringify(summary).length).toBeLessThan(MAX_SUMMARY_CHARS);
      expect(summary.shownConcursos).toBeLessThanOrEqual(10);
    }
  });

  it("keeps the first turn block, with a short question, under the limit that refuses a turn", async () => {
    const search = { ...defaultSearch, estado: [] };
    const now = new Date("2026-12-02T12:00:00Z");

    const built = new ModelInput().build(
      {
        conversationId: null,
        messages: [],
        summary: null,
        nextPosition: 1,
        usage: { requests: 0, day: "2026-12-02" },
      },
      { company, now, view: search, currentList: await listing(search), text: "e agora?" },
    );

    // result verification: 10 000 lotes of long obras leave room for the request and its sent context
    expect(built.turnTokens).toBeLessThan(ModelInput.MAX_TURN_TOKENS - 3_000);
  });
});
