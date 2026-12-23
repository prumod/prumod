import type { Result } from "@prumod/shared/model";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ParsedAnuncio } from "../../../domain/anuncio";
import {
  InvalidDate,
  InvalidLoteNumero,
  InvalidPrazo,
  InvalidPrice,
  MissingIdentity,
  NoContractType,
  NoLotes,
  NulCharacter,
  parseAnuncioText,
  SelfAlteration,
  unreadableReason,
  type ParsedAnuncioText,
  type Unreadable,
} from "./anuncioText";

// Typical tests: the Diário da República's text, as unpdf extracts it from real public anúncios
// (apps/collector/tests/fixtures/diarioDaRepublica/README.md), read into a parsed anúncio.

function fixture(identificacao: string): string {
  return readFileSync(
    new URL(
      `../../../../../../tests/fixtures/diarioDaRepublica/${identificacao}.txt`,
      import.meta.url,
    ),
    "utf8",
  );
}

/** One fixture's text with each `[printed, changed]` pair replaced once; each must be found. */
function edited(identificacao: string, ...changes: readonly [string, string][]): string {
  let text = fixture(identificacao);

  for (const [printed, changed] of changes) {
    if (!text.includes(printed)) throw new Error(`The fixture has no «${printed}».`);

    text = text.replace(printed, changed);
  }

  return text;
}

function readText(text: string, identificacao: string): Result<ParsedAnuncioText, Unreadable> {
  return parseAnuncioText(text, {
    identificacao,
    link: `https://files.diariodarepublica.pt/cp_hora/2026/12/233/${identificacao}.pdf`,
    publicationDate: "2026-12-02",
  });
}

function read(identificacao: string): Result<ParsedAnuncioText, Unreadable> {
  return readText(fixture(identificacao), identificacao);
}

function empreitadaOf(result: Result<ParsedAnuncioText, Unreadable>): ParsedAnuncio {
  if (!result.isOk) throw new Error(`Expected an empreitada, got ${result.error._tag}`);

  if (result.value.kind !== "empreitada")
    throw new Error(`Expected an empreitada, got ${result.value.kind}`);

  return result.value.anuncio;
}

function expectUnreadable(
  result: Result<ParsedAnuncioText, Unreadable>,
  expectedClass: new (...args: never[]) => Unreadable,
  expectedReason: string,
) {
  expect(result.isOk).toBe(false);

  if (!result.isOk) {
    expect(result.error).toBeInstanceOf(expectedClass);
    expect(unreadableReason[result.error._tag]).toBe(expectedReason);
  }
}

function empreitada(identificacao: string): ParsedAnuncio {
  return empreitadaOf(read(identificacao));
}

const lotesStart = "Nº: LOT-0001";
const secondLote = "Nº: LOT-0002";

const sharedPrazo =
  "10 - PRAZO DE EXECUÇÃO DO CONTRATO\nIdentificador do Lote: LOT-0001; LOT-0002\nPrazo de execução do contrato: 90 DIAS";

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

  it("reads the motivo and the description of an alteração, joining a description that wraps", () => {
    // result verification
    const anuncio = empreitada("419966402");

    expect(anuncio.motivo).toBe("Correção pelo eSender");
    expect(anuncio.descricaoAlteracoes).toBe(
      "Modificação do prazo para a apresentação de propostas e retificação da data da decisão de contratar, constante do ponto 3 do Programa do Procedimento, em consequência da correção de um erro de escrita identificado naquele documento.",
    );
    expect(empreitada("419976827").motivo).toBe("Correção pelo adquirente");
    expect(empreitada("419976827").descricaoAlteracoes).toBe(
      "Modificação do prazo para a apresentação de propostas",
    );
  });

  it.each(["419964514", "419974319"])(
    "reads the original anúncio %s without a motivo or a description",
    (id) => {
      // result verification
      const anuncio = empreitada(id);

      expect(anuncio.alters).toBeNull();
      expect(anuncio.motivo).toBeNull();
      expect(anuncio.descricaoAlteracoes).toBeNull();
    },
  );

  it.each(["419978781", "419978871"])(
    "reads %s, an Aquisição de Serviços, as another contract",
    (id) => {
      expect(read(id).getOrThrow()).toEqual({ kind: "outroContrato" });
    },
  );

  it.each(["419979421", "419979520"])(
    "reads %s, a hasta pública de alienação de bens móveis, as another contract",
    (id) => {
      expect(read(id).getOrThrow()).toEqual({ kind: "outroContrato" });
    },
  );

  it.each(["320069361", "320069634", "320069776", "320070079"])(
    "reads %s, a free-form anúncio that is not an empreitada, as another contract",
    (id) => {
      expect(read(id).getOrThrow()).toEqual({ kind: "outroContrato" });
    },
  );

  describe("a free-form empreitada (CP, no numbered template)", () => {
    it("is stored with only what it prints: one lote, its price, its deadline, no place", () => {
      const anuncio = empreitada("320069736");

      expect(anuncio).toMatchObject({
        identificacao: "320069736",
        numero: "28969/2026",
        alters: null,
        motivo: null,
        descricaoAlteracoes: null,
        entidade: { designacao: "CP - COMBOIOS DE PORTUGAL, EPE", nipcRaw: "500498601" },
        titulo:
          "Concurso CP n.º 837291- Empreitada para a manutenção da infraestrutura de via-férrea sob gestão CP",
        plataforma: null,
        deadline: new Date("2026-12-27T23:59:00Z"),
      });
      expect(anuncio.lotes).toEqual([
        {
          numero: 1,
          obra: "Concurso CP n.º 837291- Empreitada para a manutenção da infraestrutura de via-férrea sob gestão CP",
          valorCents: 135_000_000,
          cpv: null,
          locais: [],
          prazoExecucaoDias: null,
        },
      ]);
    });

    it("keeps its text without the signature that follows «Não é aplicável a parte II»", () => {
      const { texto } = empreitada("320069736");

      expect(texto).toContain("Preço Máximo Admitido: EUR 1.350.000€");
      expect(texto).toContain("Não é aplicável a parte II do Código dos Contratos Públicos");
      expect(texto).not.toContain("retirado da fixture");
      expect(texto).not.toContain("Depósito legal");
    });

    it("has no valor when the price is not printed", () => {
      const anuncio = empreitadaOf(
        readText(
          edited("320069736", ["2 Preço Máximo Admitido: EUR 1.350.000€\n", ""]),
          "320069736",
        ),
      );

      expect(anuncio.lotes[0]!.valorCents).toBeNull();
    });

    it("has no deadline when it is relative to the publication", () => {
      const anuncio = empreitadaOf(
        readText(
          edited("320069736", [
            "prorrogado por 20 dias, até\n27/12/2026",
            "de 6 dias após a publicação",
          ]),
          "320069736",
        ),
      );

      expect(anuncio.deadline).toBeNull();
    });

    it("has no deadline when the printed date does not exist", () => {
      const anuncio = empreitadaOf(
        readText(edited("320069736", ["27/12/2026", "31/02/2027"]), "320069736"),
      );

      expect(anuncio.deadline).toBeNull();
    });

    it("reads an empreitada named only by its objeto", () => {
      const anuncio = empreitadaOf(
        readText(
          edited("320069361", [
            "Constitui seu objeto Prestação",
            "Constitui seu objeto Empreitada de reparação",
          ]),
          "320069361",
        ),
      );

      expect(anuncio.lotes).toHaveLength(1);
      expect(anuncio.lotes[0]!.valorCents).toBe(24_231_543);
    });
  });

  it("cannot read a numbered anúncio without a contract type or a hasta pública", () => {
    expectUnreadable(
      readText(
        edited("419978781", ["Tipo de Contrato Principal: Aquisição de Serviços", "Outro: x"]),
        "419978781",
      ),
      NoContractType,
      "noContractType",
    );
  });

  it("cannot read a text without a contract type", () => {
    expectUnreadable(
      parseAnuncioText("PARTE L | CONTRATOS PÚBLICOS\nAviso", {
        identificacao: "1",
        link: "https://files.diariodarepublica.pt/cp_hora/2026/12/233/1.pdf",
        publicationDate: "2026-12-02",
      }),
      NoContractType,
      "noContractType",
    );
  });

  it("cannot read an empreitada without identity", () => {
    expectUnreadable(
      readText(
        "6 - OBJETO DO CONTRATO\nTipo de Contrato Principal: Empreitada de Obras Públicas\n",
        "1",
      ),
      MissingIdentity,
      "missingIdentity",
    );
  });

  describe("refuses, as unreadable, a text the database could not store as printed", () => {
    it.each([
      [
        "a NUL character",
        ["Designação do contrato: Empreitada:", "Designação do contrato: Emp\u0000reitada:"],
        NulCharacter,
        "nulCharacter",
      ],
      [
        "an impossible deadline date",
        ["14-12-2026 17:00", "31-02-2027 17:00"],
        InvalidDate,
        "invalidDate",
      ],
      [
        "an impossible deadline time",
        ["14-12-2026 17:00", "14-12-2026 24:30"],
        InvalidDate,
        "invalidDate",
      ],
      [
        "a price without digits",
        ["Preço base s/IVA: 220.000,00 EUR", "Preço base s/IVA: ...,00 EUR"],
        InvalidPrice,
        "invalidPrice",
      ],
      [
        "a price beyond a safe integer of cents",
        ["Preço base s/IVA: 220.000,00 EUR", "Preço base s/IVA: 999.999.999.999.999.999,00 EUR"],
        InvalidPrice,
        "invalidPrice",
      ],
      [
        "a prazo beyond the database's integer",
        ["180 DIAS", "9999999999 DIAS"],
        InvalidPrazo,
        "invalidPrazo",
      ],
    ] as const)("%s", (_, change, exceptionClass, reason) => {
      expectUnreadable(
        readText(edited("419978880", [change[0], change[1]]), "419978880"),
        exceptionClass,
        reason,
      );
    });

    it.each([
      ["a repeated lote number", [secondLote, "Nº: LOT-0001"]],
      ["lote number 0", [lotesStart, "Nº: LOT-0000"]],
      ["a lote number beyond the database's smallint", [secondLote, "Nº: LOT-99999"]],
    ] as const)("%s", (_, change) => {
      expectUnreadable(
        readText(edited("419966402", [change[0], change[1]]), "419966402"),
        InvalidLoteNumero,
        "invalidLoteNumero",
      );
    });

    it("an alteração that names an impossible date", () => {
      expectUnreadable(
        readText(
          edited("419966402", ["de 2026-06-17, com o ID", "de 2026-02-30, com o ID"]),
          "419966402",
        ),
        InvalidDate,
        "invalidDate",
      );
    });
  });

  it("refuses, as unreadable, an alteração that names itself as the anúncio it alters", () => {
    // result verification
    const text = edited("419966402", ["com o ID 419964514", "com o ID 419966402"]);

    expectUnreadable(readText(text, "419966402"), SelfAlteration, "selfAlteration");
  });

  it("refuses, as unreadable, an anúncio with lotes whose lotes it cannot find", () => {
    const text = edited("419966402", [lotesStart, "N.º: LOT-0001"], [secondLote, "N.º: LOT-0002"]);

    expectUnreadable(readText(text, "419966402"), NoLotes, "noLotes");
  });

  it("gives a lote without a prazo of its own the procedure's prazo, never another lote's", () => {
    const own = edited("419966402", [
      sharedPrazo,
      "10 - PRAZO DE EXECUÇÃO DO CONTRATO\nIdentificador do Lote: LOT-0001\nPrazo de execução do contrato: 90 DIAS",
    ]);

    expect(
      empreitadaOf(readText(own, "419966402")).lotes.map((each) => each.prazoExecucaoDias),
    ).toEqual([90, null]);

    const procedure = edited("419966402", [
      sharedPrazo,
      "10 - PRAZO DE EXECUÇÃO DO CONTRATO\nPrazo de execução do contrato: 120 DIAS\nIdentificador do Lote: LOT-0001\nPrazo de execução do contrato: 90 DIAS",
    ]);

    expect(
      empreitadaOf(readText(procedure, "419966402")).lotes.map((each) => each.prazoExecucaoDias),
    ).toEqual([90, 120]);
  });

  describe("section headings", () => {
    it("reads a numbered list inside a section as that section's text", () => {
      const anuncio = empreitadaOf(
        readText(
          edited("419978880", [
            "13 - CONDIÇÕES DE APRESENTAÇÃO",
            "1 - DEMOLIÇÕES\n6 - Obras complementares\n9 - ARRANJOS EXTERIORES\n13 - CONDIÇÕES DE APRESENTAÇÃO",
          ]),
          "419978880",
        ),
      );

      expect(anuncio.entidade.designacao).toBe("Município de Oliveira de Azeméis");
      expect(anuncio.lotes[0]?.locais).toHaveLength(1);
      expect(anuncio.deadline).toEqual(new Date("2026-12-14T17:00:00Z"));
      expect(anuncio.texto).toContain("9 - ARRANJOS EXTERIORES");
    });

    it("reads a capitalised list line in section 6 numbered as a later section as section 6's text", () => {
      const anuncio = empreitadaOf(
        readText(
          edited("419978880", [
            "Descrição: Empreitada: Reabilitação e Ampliação da Escola Básica de Madail",
            "Descrição: Empreitada: Reabilitação e Ampliação da Escola Básica de Madail\n9 - ARRANJOS EXTERIORES",
          ]),
          "419978880",
        ),
      );

      expect(anuncio.lotes[0]?.locais).toEqual([
        {
          distrito: "Aveiro",
          concelho: "Oliveira de Azemeis",
          freguesia:
            "União das Freguesias de Oliveira de Azeméis, Santiago de Riba-Ul, Ul, Macinhata da Seixa e Madail",
        },
      ]);
      expect(anuncio.lotes[0]?.prazoExecucaoDias).toBe(180);
      expect(anuncio.deadline).toEqual(new Date("2026-12-14T17:00:00Z"));
      expect(anuncio.texto).toContain("9 - ARRANJOS EXTERIORES");
    });

    it("never stores section 28's authors, even when a line there looks like a heading", () => {
      const anuncio = empreitadaOf(
        readText(
          edited("419978880", [
            "Nome: [retirado da fixture]",
            "Nome: [retirado da fixture]\n1 - JOSÉ AUTOR\n3 - Maria Autora\n27 - ANA AUTORA",
          ]),
          "419978880",
        ),
      );

      expect(anuncio.texto).not.toMatch(/AUTOR|Autora|retirado da fixture/);
    });
  });
});
