import { randomUUID } from "node:crypto";
import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import { empreitada } from "../../../../tests/support/anuncios";
import { Concurso } from "./concurso.entity";
import { entidadeKey } from "./entidadeAdjudicante";

// Typical tests: applying an anúncio the concurso already holds, as a rerun does.

const places = PlaceCatalogue.caop2025();

function concursoOf(numero: string) {
  const anuncio = empreitada(numero);

  return Concurso.fromFirstAnuncio(anuncio, {
    entidade: {
      ...entidadeKey(anuncio.entidade.designacao, anuncio.entidade.nipcRaw),
      id: randomUUID(),
    },
    places,
    collectedAt: new Date("2026-12-02T10:30:00Z"),
    newId: randomUUID,
  });
}

describe("Concurso.applyAnuncio", () => {
  it("changes nothing when the same IdIncm is applied twice", () => {
    const concurso = concursoOf("28442/2026");
    const before = structuredClone(concurso.props);

    const once = concurso.applyAnuncio(empreitada("28442/2026"));
    const twice = once.applyAnuncio(empreitada("28442/2026"));

    expect(twice).toBe(concurso);
    expect(twice.props).toEqual(before);
    expect(twice.props.anuncios).toHaveLength(1);
  });

  it("refuses to merge another IdIncm until the complete recolha", () => {
    expect(() => concursoOf("28442/2026").applyAnuncio(empreitada("28443/2026"))).toThrow(
      /not supported yet/,
    );
  });

  it("refuses to open a concurso without lotes", () => {
    const anuncio = empreitada("28442/2026", { lotes: [] });

    expect(Concurso.notMergedYet(anuncio, places)).toBe("semLotes");
    expect(() =>
      Concurso.fromFirstAnuncio(anuncio, {
        entidade: { ...entidadeKey("Município", null), id: randomUUID() },
        places,
        collectedAt: new Date("2026-12-02T10:30:00Z"),
        newId: randomUUID,
      }),
    ).toThrow(/semLotes/);
  });
});
