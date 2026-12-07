import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import type { PublicLoteReadModel } from "../../domain/candidateLote.readModel.js";
import { InMemoryLoteRepositorySpy } from "../../repos/lote/InMemoryLoteRepositorySpy.js";
import { InMemoryLoteCategoriaRepositorySpy } from "../../repos/loteCategoria/InMemoryLoteCategoriaRepositorySpy.js";
import {
  SetLoteCategoriaUseCase,
  setLoteCategoriaRefusalStep,
} from "./setLoteCategoria.useCase.js";

// Typical test (design A31): a lote outside the radius is refused before the company's old
// categoria is read, so the DataChange can never show it. The scenario shows the refusal and that
// nothing changes; only a spy on the categoria repository shows that it was never read.

const leiria = {
  id: "company",
  location: { latitude: 39.7436, longitude: -8.8071 },
  radius: 10,
};

// A lote «Todo o concelho» of Pombal, about 30 km from Leiria.
const pombal: PublicLoteReadModel = {
  id: "00000000-0000-4000-8000-000000000001",
  numero: 1,
  obra: "Requalificação do Moinho",
  placeKind: "todoConcelho",
  placeId: "1015:todo",
  distritoCode: "10",
  latitude: 39.9155,
  longitude: -8.6291,
  pointApproximate: false,
  valorCents: null,
  prazoExecucaoDias: null,
  categoriaCpv: null,
  concurso: {
    id: "concurso",
    titulo: "Requalificação do Moinho",
    entidadeId: "entidade",
    entidadeDesignacao: "Município de Pombal",
    publicationDate: "2026-12-02",
    deadline: null,
    alterado: false,
    intencaoCancelamento: false,
    lotesAlterados: false,
  },
};

describe("SetLoteCategoriaUseCase outside the radius", () => {
  it("refuses before it reads or writes the company's categoria", async () => {
    const categorias = new InMemoryLoteCategoriaRepositorySpy();

    const input = { loteId: pombal.id, categoria: "3" } as const;

    const result = await new SetLoteCategoriaUseCase({
      lotes: new InMemoryLoteRepositorySpy([pombal], [], categorias),
      categorias,
      places: PlaceCatalogue.caop2025(),
    }).execute(
      {
        company: leiria,
        actor: { kind: "person", userId: "ana" },
        now: new Date("2026-12-02T10:00:00Z"),
      },
      input,
    );

    const step = result.match({
      ok: ({ step }) => step,
      err: (exception) => setLoteCategoriaRefusalStep(input, exception),
    });

    // communication verification
    expect(result.isOk).toBe(false);
    expect(step).toMatchObject({ outcome: "refused", reason: "outsideRadius" });
    expect(categorias.calls).toEqual([]);
  });
});
