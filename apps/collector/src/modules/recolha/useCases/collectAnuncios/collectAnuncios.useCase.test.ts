import { randomUUID } from "node:crypto";
import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import { empreitada, idIncmOf } from "../../../../../tests/support/anuncios";
import {
  CollectAnunciosUseCase,
  FixedClock,
  FixtureAnuncioSource,
  InMemoryConcursoRepository,
  InMemoryRecolhaRepository,
  InMemoryWriteBatches,
} from "../../recolha";

// Typical test: an anúncio whose concurso is stored but whose feed item has no record goes
// through Concurso.applyAnuncio, twice over two runs, and is never stored again.

function collector(source: FixtureAnuncioSource, concursos: InMemoryConcursoRepository) {
  const recolhas = new InMemoryRecolhaRepository();

  return {
    recolhas,
    useCase: new CollectAnunciosUseCase({
      source,
      concursos,
      recolhas,
      batches: new InMemoryWriteBatches(),
      places: PlaceCatalogue.caop2025(),
      clock: new FixedClock(new Date("2026-12-02T10:25:00Z")),
      newId: randomUUID,
    }),
  };
}

describe("CollectAnunciosUseCase", () => {
  it("applies an anúncio its concurso already holds without storing it again", async () => {
    const source = new FixtureAnuncioSource("2026-12-02");
    const concursos = new InMemoryConcursoRepository();
    const read = { kind: "empreitada", anuncio: empreitada("28442/2026") } as const;

    source.publish(idIncmOf("28442/2026"), read);
    await collector(source, concursos).useCase.execute();

    const [stored] = concursos.all();

    // Two later runs that have lost the item's record: each applies the same IdIncm again.
    for (const run of [1, 2]) {
      const { useCase, recolhas } = collector(source, concursos);

      expect(await useCase.execute(), `run ${run}`).toMatchObject({ outcome: "ok" });
      expect((await recolhas.findItem("dr", idIncmOf("28442/2026")))?.status).toBe("empreitada");
    }

    expect(source.readCount(idIncmOf("28442/2026"))).toBe(3);
    expect(concursos.all()).toEqual([stored]);
  });
});
