import { describe, expect, it } from "vitest";
import type { ConcursoDetail } from "../../../shared/modules/discovery/discovery.js";
import { ConcursoPanelViewModel, httpsLinkOf } from "./concursoPanel.viewModel.js";

describe("the link of an anúncio in the consulta", () => {
  it("opens an https address", () => {
    // result verification
    expect(httpsLinkOf("https://diariodarepublica.pt/dr/detalhe/anuncio/1")).toBe(
      "https://diariodarepublica.pt/dr/detalhe/anuncio/1",
    );
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<p>x</p>",
    "http://diariodarepublica.pt/x",
    "no link",
    "",
  ])("does not open «%s»", (link) => {
    // result verification
    expect(httpsLinkOf(link)).toBeNull();
  });

  it("has no link when the anúncio has none", () => {
    // result verification
    expect(httpsLinkOf(null)).toBeNull();
  });
});

const concursoOf = (overrides: Partial<ConcursoDetail> = {}): ConcursoDetail => ({
  id: "33333333-3333-4333-8333-333333333333",
  titulo: "Escola Básica de Marrazes",
  entidade: "Município de Leiria",
  plataforma: "AcinGov",
  publicationDate: "2026-12-02",
  deadline: null,
  estado: "aberto",
  alterado: false,
  anuncios: [],
  lotes: [],
  ...overrides,
});

const plataformaOf = (concurso: ConcursoDetail) =>
  ConcursoPanelViewModel.fromDomain(concurso).facts.find((fact) => fact.label === "Plataforma");

describe("the plataforma fact of the consulta", () => {
  it("is citable when the concurso stores a plataforma", () => {
    // result verification
    expect(plataformaOf(concursoOf({ plataforma: "AcinGov" }))).toEqual({
      label: "Plataforma",
      value: "AcinGov",
      citable: "plataforma",
    });
  });

  it("shows the «—» placeholder and is not citable when the concurso stores none", () => {
    // result verification: the placeholder is not an excerpt of the concurso's data.
    expect(plataformaOf(concursoOf({ plataforma: null }))).toEqual({
      label: "Plataforma",
      value: "—",
      citable: null,
    });
  });
});
