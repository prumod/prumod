import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { AnuncioRead, ParsedAnuncio } from "../domain/anuncio";
import { parseAnuncioText } from "./anuncioText";

// Typical tests: the Diário da República's text, as unpdf extracts it from real public anúncios
// (apps/collector/tests/fixtures/diarioDaRepublica/README.md), read into a parsed anúncio.

function read(identificacao: string): AnuncioRead {
  const text = readFileSync(
    new URL(`../../../../tests/fixtures/diarioDaRepublica/${identificacao}.txt`, import.meta.url),
    "utf8",
  );

  return parseAnuncioText(text, {
    identificacao,
    link: `https://files.diariodarepublica.pt/cp_hora/2026/12/233/${identificacao}.pdf`,
    publicationDate: "2026-12-02",
  });
}

function empreitada(identificacao: string): ParsedAnuncio {
  const result = read(identificacao);

  if (result.kind !== "empreitada") throw new Error(`Expected an empreitada, got ${result.kind}`);

  return result.anuncio;
}

describe("parseAnuncioText", () => {
  it("reads an empreitada without lotes as one lote numbered 1", () => {
    const anuncio = empreitada("419978880");

    expect(anuncio).toMatchObject({
      identificacao: "419978880",
      numero: "28442/2026",
      publicationDate: "2026-12-02",
      link: "https://files.diariodarepublica.pt/cp_hora/2026/12/233/419978880.pdf",
      alters: null,
      entidade: { designacao: "Município de Oliveira de Azeméis", nipcRaw: "506302970" },
      titulo: "Empreitada: Reabilitação e Ampliação da Escola Básica de Madail",
      plataforma: "ACIN",
      deadline: new Date("2026-12-14T17:00:00Z"),
    });
    expect(anuncio.lotes).toEqual([
      {
        numero: 1,
        obra: "Empreitada: Reabilitação e Ampliação da Escola Básica de Madail",
        valorCents: 22_000_000,
        cpv: "45214210",
        locais: [
          {
            distrito: "Aveiro",
            concelho: "Oliveira de Azemeis",
            freguesia:
              "União das Freguesias de Oliveira de Azeméis, Santiago de Riba-Ul, Ul, Macinhata da Seixa e Madail",
          },
        ],
        prazoExecucaoDias: 180,
      },
    ]);
  });

  it("keeps the text without section 28 and without the page headers", () => {
    const { texto } = empreitada("419978880");

    expect(texto).toContain("Designação do contrato: Empreitada: Reabilitação e Ampliação");
    expect(texto).toContain("27 - IDENTIFICAÇÃO E CONTACTOS DO ÓRGÃO DE RECURSOS ADMINISTRATIVOS");
    expect(texto).not.toContain("28 - IDENTIFICAÇÃO DO(S) AUTOR(ES)");
    expect(texto).not.toContain("[retirado da fixture]");
    expect(texto).not.toContain("Depósito legal");
    expect(texto).not.toMatch(/^2\.ª série$/m);
  });

  it("joins a designação that the page wraps onto two lines", () => {
    const anuncio = empreitada("419978900");

    expect(anuncio.titulo).toBe(
      "EMPREITADA - EN253 - KM36+530 A KM45+730- ESTABILIZAÇÃO DE TALUDES DE ESCAVAÇÃO",
    );
    expect(anuncio.lotes[0]?.locais).toHaveLength(3);
    expect(anuncio.lotes[0]?.locais[2]).toEqual({
      distrito: "Setúbal",
      concelho: "Alcácer do Sal",
      freguesia: "Freguesia de Santa Susana",
    });
  });

  it("reads «Distrito: Todos» as printed", () => {
    expect(empreitada("419979006").lotes[0]?.locais).toEqual([
      { distrito: "Todos", concelho: "Todos", freguesia: "Todas" },
    ]);
  });

  it("reads each lote of an alteração with its own valor, CPV, place and prazo", () => {
    const anuncio = empreitada("419966402");

    const miranda = {
      distrito: "Coimbra",
      concelho: "Miranda do Corvo",
      freguesia: "Freguesia de Miranda do Corvo",
    };

    expect(anuncio.numero).toBe("17369/2026");
    expect(anuncio.alters).toEqual({
      identificacao: "419964514",
      numero: "15608/2026",
      publicationDate: "2026-06-17",
    });
    expect(anuncio.lotes).toEqual([
      {
        numero: 1,
        obra: "CONSTRUÇÃO DE RELVADO SINTETICO DE CAMPO DE FUTEBOL DE 11 - MEÃS - LOTE 1 - PREPARAÇÃO E MODELAÇÃO DO TERRENO",
        valorCents: 6_640_704,
        cpv: "45236119",
        locais: [miranda],
        prazoExecucaoDias: 90,
      },
      {
        numero: 2,
        obra: "CONSTRUÇÃO DE RELVADO SINTETICO DE CAMPO DE FUTEBOL DE 11 - MEÃS - LOTE 2 - RELVADO SINTÉTICO E RELVA",
        valorCents: 34_420_478,
        cpv: "45236119",
        locais: [miranda],
        prazoExecucaoDias: 90,
      },
    ]);
  });

  it("keeps section 29 of an alteração, without the footer that follows it", () => {
    const { texto } = empreitada("419976827");

    expect(texto).toContain("29 - ALTERAÇÃO");
    expect(texto).toContain("Descrição das Alterações: Modificação do prazo para a apresentação");
    expect(texto).not.toContain("[retirado da fixture]");
    expect(texto).not.toContain("Depósito legal");
    expect(texto).not.toMatch(/^419976827$/m);
  });

  it("reads the altered anúncio of an alteração", () => {
    expect(empreitada("419976827").alters).toEqual({
      identificacao: "419974319",
      numero: "24618/2026",
      publicationDate: "2026-10-06",
    });
  });

  it.each(["419978781", "419978871"])(
    "reads %s, an Aquisição de Serviços, as another contract",
    (id) => {
      expect(read(id)).toEqual({ kind: "outroContrato" });
    },
  );

  it("cannot read a text without a contract type", () => {
    expect(
      parseAnuncioText("PARTE L | CONTRATOS PÚBLICOS\nAviso", {
        identificacao: "1",
        link: "https://files.diariodarepublica.pt/cp_hora/2026/12/233/1.pdf",
        publicationDate: "2026-12-02",
      }),
    ).toEqual({ kind: "unreadable", reason: "noContractType" });
  });
});
