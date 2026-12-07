import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import type { PublicLoteReadModel } from "../../domain/candidateLote.readModel.js";
import { defaultSearch } from "../../domain/discoverySearch.js";
import { InMemoryLoteRepositorySpy } from "../../repos/lote/InMemoryLoteRepositorySpy.js";
import { InMemoryRecolhaRepositorySpy } from "../../repos/recolha/InMemoryRecolhaRepositorySpy.js";
import { ListLotesUseCase } from "./listLotes.useCase.js";

// Typical test of the pure pass (design «Lote listing», CPU): 10 000 lotes are listed in a time
// that a quadratic pass could not meet. The bound is generous, because CI hosts vary.
describe("ListLotesUseCase over 10 000 lotes", () => {
  it("decides the radius, the groups and the order in well under a second", async () => {
    const lotes: PublicLoteReadModel[] = Array.from({ length: 10_000 }, (_, index) => ({
      id: String(index),
      numero: (index % 5) + 1,
      obra: "Obra " + index,
      placeKind: "freguesia",
      placeId: "100934",
      distritoCode: "10",
      latitude: 39.7436 + (index % 100) / 100,
      longitude: -8.8071,
      pointApproximate: false,
      valorCents: 1_000_000,
      prazoExecucaoDias: null,
      categoriaCpv: "1",
      concurso: {
        id: "concurso-" + Math.floor(index / 5),
        titulo: "Concurso " + Math.floor(index / 5),
        entidadeId: "entidade-" + (index % 20),
        entidadeDesignacao: "Município " + (index % 20),
        publicationDate: "2026-12-02",
        deadline: null,
        alterado: false,
        intencaoCancelamento: false,
        lotesAlterados: false,
      },
    }));

    const useCase = new ListLotesUseCase({
      lotes: new InMemoryLoteRepositorySpy(lotes),
      recolhas: new InMemoryRecolhaRepositorySpy([]),
      places: PlaceCatalogue.caop2025(),
    });

    const started = performance.now();

    const list = (
      await useCase.execute(
        {
          company: {
            id: "company",
            location: { latitude: 39.7436, longitude: -8.8071 },
            radius: 50,
          },
          now: new Date("2026-12-02T10:00:00Z"),
        },
        defaultSearch,
      )
    ).getOrThrow();

    // result verification
    expect(list.count).toBeGreaterThan(0);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
