import { describe, expect, it } from "vitest";
import { PlaceCatalogue } from "@prumod/shared/places";
import type { PublicLoteReadModel } from "../../domain/candidateLote.readModel.js";
import { nameWords } from "../../domain/concursoName.js";
import { InMemoryLoteRepositorySpy } from "../../repos/lote/InMemoryLoteRepositorySpy.js";
import { InMemoryRecolhaRepositorySpy } from "../../repos/recolha/InMemoryRecolhaRepositorySpy.js";
import { ListLotesUseCase } from "../listLotes/listLotes.useCase.js";
import { presentCandidates, presentFindConcursoEffect } from "./findConcurso.mapper.js";
import { FindConcursoUseCase } from "./findConcurso.useCase.js";

// Typical test (risk gate S1, spec review A LOW 8): the name search ignores the particles that
// every title holds, and tells the model about a concurso it cannot place and about candidates it
// left out, instead of dropping them silently.

const places = PlaceCatalogue.caop2025();
const COMPANY = { id: "company", location: { latitude: 39.7436, longitude: -8.8071 }, radius: 50 };
const NOW = new Date("2026-12-02T12:00:00Z");

function lote(titulo: string, place: Partial<PublicLoteReadModel>): PublicLoteReadModel {
  return {
    id: `lote-${titulo}`,
    numero: 1,
    obra: "Obra",
    placeKind: "todoPais",
    placeId: "pais:todo",
    distritoCode: null,
    latitude: null,
    longitude: null,
    pointApproximate: false,
    valorCents: null,
    prazoExecucaoDias: null,
    categoriaCpv: null,
    concurso: {
      id: `concurso-${titulo}`,
      titulo,
      entidadeId: "entidade",
      entidadeDesignacao: "Município",
      publicationDate: "2026-12-01",
      deadline: null,
      alterado: false,
      intencaoCancelamento: false,
      lotesAlterados: false,
    },
    ...place,
  };
}

function searchOver(lotes: readonly PublicLoteReadModel[]) {
  const repository = new InMemoryLoteRepositorySpy(lotes);

  return new FindConcursoUseCase({
    lotes: repository,
    places,
    listLotes: new ListLotesUseCase({
      lotes: repository,
      recolhas: new InMemoryRecolhaRepositorySpy([]),
      places,
    }),
  });
}

describe("nameWords", () => {
  it("drops the particles shorter than three letters and keeps a number", () => {
    // result verification
    expect(nameWords("Abre a empreitada de obras da escola n.º 2")).toEqual([
      "abre",
      "empreitada",
      "obras",
      "escola",
      "2",
    ]);
  });
});

describe("FindConcursoUseCase", () => {
  it("lists a concurso outside the radius that has no point, with no distance", async () => {
    // result verification
    const faro = places.findDistrito("Faro");

    const found = (
      await searchOver([
        lote("Mercado de Faro", {
          placeKind: "todoDistrito",
          placeId: `${faro?.id}:todo`,
          distritoCode: faro?.id ?? null,
        }),
      ]).execute({ company: COMPANY, now: NOW }, "mercado faro")
    ).match({ ok: (value) => value, err: (error: never) => error });

    expect(found.inside).toEqual([]);
    expect(found.outside).toEqual([{ titulo: "Mercado de Faro", distanceKm: null }]);
    expect(presentCandidates(found)).toMatchObject({
      outside: [{ titulo: "Mercado de Faro", distancia: "distância desconhecida" }],
    });
  });

  it("tells the model when more concursos match than the lists hold", async () => {
    // result verification
    const many = Array.from({ length: 12 }, (_, index) => lote(`Escola ${index}`, {}));

    const found = (await searchOver(many).execute({ company: COMPANY, now: NOW }, "escola")).match({
      ok: (value) => value,
      err: (error: never) => error,
    });

    expect(found.inside).toHaveLength(10);
    expect(found.cut).toBe(true);
    expect(presentCandidates(found)).toMatchObject({
      aviso:
        "Atenção: há mais concursos com este nome do que os mostrados; use um nome mais específico.",
    });
    expect(presentFindConcursoEffect({ name: "escola" }, found)).toContain(
      "há mais concursos com este nome do que os mostrados",
    );
  });

  it("says nothing of a cut when the lists hold every match", async () => {
    // result verification
    const found = (
      await searchOver([lote("Escola 1", {})]).execute({ company: COMPANY, now: NOW }, "escola")
    ).match({ ok: (value) => value, err: (error: never) => error });

    expect(found.cut).toBe(false);
    expect(presentCandidates(found)).not.toHaveProperty("aviso");
  });
});
