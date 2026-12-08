import { describe, expect, it } from "vitest";
import { PlaceCatalogue } from "@prumod/shared/places";
import type { PublicLoteReadModel } from "../../domain/candidateLote.readModel.js";
import { nameWords } from "../../domain/concursoName.js";
import { InMemoryLoteRepositorySpy } from "../../repos/lote/InMemoryLoteRepositorySpy.js";
import { InMemoryRecolhaRepositorySpy } from "../../repos/recolha/InMemoryRecolhaRepositorySpy.js";
import { ListLotesUseCase } from "../listLotes/listLotes.useCase.js";
import { presentCandidates, presentFindConcursoEffect } from "./findConcurso.mapper.js";
import { FindConcursoUseCase, MAX_LOTES_PER_CONCURSO } from "./findConcurso.useCase.js";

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

  it("ranks the concursos inside the radius before nearer ones outside, those with no point included (risk review 7)", async () => {
    // result verification
    const leiria = places.findDistrito("Leiria");

    // 60 concursos with a point 70 km away: outside the radius, and nearer than «no point».
    const outside = Array.from({ length: 60 }, (_, index) =>
      lote(`Escola ${index}`, {
        placeKind: "freguesia",
        placeId: "x",
        latitude: 40.4 + index * 0.0001,
        longitude: -8.8,
      }),
    );

    const found = (
      await searchOver([
        ...outside,
        lote("Escola nacional", {}),
        lote("Escola distrital", {
          placeKind: "todoDistrito",
          placeId: `${leiria?.id}:todo`,
          distritoCode: leiria?.id ?? null,
        }),
      ]).execute({ company: COMPANY, now: NOW }, "escola")
    ).match({ ok: (value) => value, err: (error: never) => error });

    expect(found.inside.map((candidate) => candidate.titulo).toSorted()).toEqual([
      "Escola distrital",
      "Escola nacional",
    ]);
    expect(found.cut).toBe(true);
  });

  it("reads the nearest lotes of a concurso only, and tells the model how many it left unread", async () => {
    // result verification
    const lotes = Array.from({ length: 25 }, (_, index) =>
      lote("Escola grande", {
        id: `lote-${index}`,
        numero: index + 1,
        placeKind: "freguesia",
        placeId: "x",
        latitude: 39.75 + index * 0.001,
        longitude: -8.8071,
      }),
    );

    const repository = new InMemoryLoteRepositorySpy(lotes);

    const matches = await repository.findByTitleWords(["escola"], {
      to: COMPANY.location,
      radiusKm: COMPANY.radius,
      insideDistritos: [],
      limit: 51,
      lotesPerConcurso: MAX_LOTES_PER_CONCURSO,
    });

    expect(matches.lotes).toHaveLength(MAX_LOTES_PER_CONCURSO);
    expect(matches.omittedLotes).toBe(25 - MAX_LOTES_PER_CONCURSO);

    const found = (await searchOver(lotes).execute({ company: COMPANY, now: NOW }, "escola")).match(
      { ok: (value) => value, err: (error: never) => error },
    );

    expect(found.omittedLotes).toBe(25 - MAX_LOTES_PER_CONCURSO);
    expect(found.inside[0]?.distanceKm).toBe(1);
    expect(presentCandidates(found)).toMatchObject({
      aviso: "Atenção: não li 15 lotes destes concursos, só os mais próximos de cada um.",
    });
  });
});
