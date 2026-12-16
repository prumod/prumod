import { describe, expect, it } from "vitest";
import type { ConcursoGroup } from "../../../shared/modules/discovery/discovery.js";
import { demoAnswer } from "./demoAnswer.js";

function group(titulo: string, deadline: string | null, valorCents: number | null): ConcursoGroup {
  return {
    titulo,
    concursoId: titulo,
    alterado: false,
    publicationDate: "2026-01-01",
    deadline,
    estado: deadline ? "aberto" : "prazoNaoIndicado",
    lotes: [
      {
        id: titulo,
        numero: 1,
        obra: titulo,
        categoria: "1",
        categoriaOrigem: "cpv",
        valorCents,
        place: { distrito: "Leiria", concelho: "Leiria", freguesia: null },
        distanceKm: 1,
        pointApproximate: false,
        warnings: [],
      },
    ],
  };
}

describe("demo assistant", () => {
  const park = group("Parque", "2026-05-04T10:00:00Z", 25000);
  const road = group("Estrada", "2026-05-03T10:00:00Z", 10000);
  const school = group("Escola", null, null);

  it("finds the next open deadline regardless of listing order", () => {
    // result verification
    expect(demoAnswer("Próximo prazo?", [park, road, school])).toContain("Estrada");
    expect(demoAnswer("Próximo prazo?", [park, { ...road, estado: "prazoTerminado" }])).toContain(
      "Parque",
    );
    expect(demoAnswer("Próximo prazo?", [school])).toContain("Não há concursos abertos");
  });

  it("compares only the announced amounts in the current results", () => {
    // result verification
    expect(demoAnswer("Qual é o mais caro?", [road, school, park])).toContain("Parque");
    expect(demoAnswer("Qual é o mais caro?", [school])).toContain("Nenhum lote");
    expect(demoAnswer("Resumo", [])).toContain("limpar os filtros");
    expect(demoAnswer("Alterar a categoria", [road])).toContain("Escolha uma das perguntas");
  });
});
