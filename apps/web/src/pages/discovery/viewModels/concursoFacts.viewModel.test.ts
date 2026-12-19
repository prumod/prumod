import { describe, expect, it } from "vitest";
import {
  concursoFacts,
  type ConcursoGroup,
  type ListedLote,
} from "../../../shared/modules/discovery/discovery.js";
import { concursoFields } from "./concursoFacts.viewModel.js";

const lote: ListedLote = {
  id: "lote",
  numero: 1,
  obra: "Obra",
  categoria: "1",
  categoriaOrigem: "cpv",
  valorCents: 100_000,
  place: { distrito: "Leiria", concelho: "Leiria", freguesia: "Todo o concelho" },
  distanceKm: 3,
  pointApproximate: false,
  warnings: [],
};

function fieldsFor(place: ListedLote["place"]) {
  const lotes = [{ ...lote, place }];

  const group: ConcursoGroup = {
    concursoId: "concurso",
    titulo: "Concurso",
    publicationDate: "2026-12-02",
    deadline: null,
    estado: "prazoNaoIndicado",
    alterado: false,
    facts: concursoFacts(lotes),
    lotes,
  };

  return Object.fromEntries(concursoFields(group).map(({ label, value }) => [label, value]));
}

describe("concurso geographic summary", () => {
  it("keeps the concelho while leaving its freguesia indeterminate", () => {
    const fields = fieldsFor(lote.place);

    expect(fields["Distrito"]).toBe("Leiria");
    expect(fields["Concelho"]).toBe("Leiria");
    expect(fields["Freguesia"]).toBe("Indeterminada");
    expect(fields["Local da execução"]).toBe("Leiria › Leiria › Todo o concelho");
  });

  it("does not infer a distrito from a national scope", () => {
    const fields = fieldsFor({ distrito: "Todo o país", concelho: null, freguesia: null });

    expect(fields["Distrito"]).toBe("Indeterminado");
    expect(fields["Local da execução"]).toBe("Todo o país");
  });
});
