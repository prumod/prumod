import { Column, SQL, is } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleLoteRepository } from "./DrizzleLoteRepository.server.js";

// Typical test (design «Lote listing»: listing columns only, no anúncio text, no provenance): the
// query selects exactly the columns of CandidateLoteReadModel (the company's manual categoria is the one column of its own table), so a concurso's texto, which repeats on
// every one of its lotes, and a lote's local_anuncio never leave the database.

type Selected = Record<string, Column | SQL>;

// A database that records what the repository selects and returns no rows.
function recordingDatabase() {
  const selections: Selected[] = [];

  const query = {
    from: () => query,
    innerJoin: () => query,
    leftJoin: () => query,
    where: () => query,
    then: (resolve: (rows: never[]) => void) => resolve([]),
  };

  const database = {
    select: (fields: Selected) => {
      selections.push(fields);

      return query;
    },
  };

  return { database, selections };
}

describe("DrizzleLoteRepository's query", () => {
  it("selects only the columns of the listing, never a whole row", async () => {
    const { database, selections } = recordingDatabase();

    // SAFETY: the repository only calls select().from().innerJoin().leftJoin().where() on the database.
    await new DrizzleLoteRepository(database as never).findCandidates("company", {
      box: { minLatitude: 39, maxLatitude: 40, minLongitude: -9, maxLongitude: -8 },
      publicationDate: {},
      deadlineNotBefore: null,
    });

    const values = Object.values(selections[0] ?? {});
    const columns = values.filter((value) => is(value, Column)).map((column) => column.name);
    const computed = values.filter((value) => is(value, SQL));

    // result verification
    expect(selections).toHaveLength(1);
    expect(columns.toSorted()).toEqual(
      [
        "id",
        "numero",
        "obra",
        "place_kind",
        "place_id",
        "distrito_code",
        "latitude",
        "longitude",
        "point_approximate",
        "valor_cents",
        "prazo_execucao_dias",
        "categoria_cpv",
        "categoria",
        "id",
        "titulo",
        "entidade_id",
        "designacao",
        "deadline",
        "alterado",
        "intencao_cancelamento",
        "lotes_alterados",
      ].toSorted(),
    );
    // The publication date, written as text.
    expect(computed).toHaveLength(1);
    expect(columns).not.toContain("texto");
    expect(columns).not.toContain("local_anuncio");
    // Nothing else, such as a whole table, is selected.
    expect(values).toHaveLength(columns.length + computed.length);
  });
});

// Typical test (risk gate 3, should-fix 7): a request that searches again with other dates reads
// again, and keeps only the candidates of its latest narrowing, never one array of up to 10 000
// lotes for each narrowing it has tried.
describe("DrizzleLoteRepository's candidates of a request", () => {
  const box = { minLatitude: 39, maxLatitude: 40, minLongitude: -9, maxLongitude: -8 };

  const narrowing = (from: string) => ({
    box,
    publicationDate: { from },
    deadlineNotBefore: null,
  });

  it("reads once for the same narrowing", async () => {
    const { database, selections } = recordingDatabase();

    // SAFETY: the repository only calls select().from().innerJoin().leftJoin().where() on the database.
    const lotes = new DrizzleLoteRepository(database as never);

    await lotes.findCandidates("company", narrowing("2026-11-01"));
    await lotes.findCandidates("company", narrowing("2026-11-01"));

    // result verification
    expect(selections).toHaveLength(1);
  });

  it("keeps the candidates of its latest narrowing only, so another narrowing reads again", async () => {
    const { database, selections } = recordingDatabase();

    // SAFETY: the repository only calls select().from().innerJoin().leftJoin().where() on the database.
    const lotes = new DrizzleLoteRepository(database as never);

    await lotes.findCandidates("company", narrowing("2026-11-01"));
    await lotes.findCandidates("company", narrowing("2026-11-02"));
    await lotes.findCandidates("company", narrowing("2026-11-01"));

    // result verification: the first narrowing's candidates were dropped when the second came
    expect(selections).toHaveLength(3);
  });
});
