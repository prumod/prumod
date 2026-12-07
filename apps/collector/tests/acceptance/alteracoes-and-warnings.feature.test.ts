import { categorias, cpvPrefixTable } from "@prumod/shared/categorias";
import { expect } from "vitest";
import { feature } from "../../../../features/recolha/alteracoes-and-warnings.feature";
import { CpvTable, lisbonDate } from "../../src/modules/recolha/recolha";
import type { Concurso, ParsedAnuncio, ParsedLote } from "../../src/modules/recolha/recolha";
import { cents, empreitada, fields, idIncmOf, isoDate, lote } from "../support/anuncios";
import {
  avisosOf,
  concursoTitled,
  deadlineOf,
  loteNumeroOf,
  printedMarrazes,
  single,
} from "../support/concursos";
import { RecolhaWorld } from "../support/recolhaWorld";

// High-value unit tests: CollectAnunciosUseCase through runRecolha, with the in-memory repositories
// and the fixture anúncio source. The anúncios are the real public anúncio n.º 28442/2026 (the
// defaults of tests/support/anuncios.ts) with the fields each scenario names.

type World = { world: RecolhaWorld };

const earlierRun = new Date("2026-11-25T10:00:00Z");

/** The anúncio an earlier or a new publication gives: the Moinho, with a lote in Marrazes. */
function moinho(
  numero: string,
  publicationDate: string,
  overrides: Partial<Omit<ParsedAnuncio, "identificacao" | "numero">> = {},
) {
  return empreitada(numero, {
    titulo: "Requalificação do Moinho",
    publicationDate,
    deadline: deadlineOf("01/12/2026 17:00"),
    lotes: [lote({ numero: 1, locais: [printedMarrazes], valorCents: 20_000_000 })],
    ...overrides,
  });
}

/** What an alteração prints about the anúncio it alters. */
function altering(numero: string, publicationDate: string) {
  return { identificacao: idIncmOf(numero), numero, publicationDate };
}

function printedLocal(text: string) {
  const [distrito, concelho, freguesia] = text.split(", ");

  return {
    distrito: distrito!,
    concelho: concelho!,
    freguesia: freguesia === "Marrazes e Barosa" ? printedMarrazes.freguesia : freguesia!,
  };
}

/** The lotes a table of «identificador | obra | valor anunciado» rows prints. */
function lotesOf(table: readonly Readonly<Record<string, string>>[]): ParsedLote[] {
  return table.map((row) =>
    lote({
      numero: loteNumeroOf(row["identificador"]!),
      obra: row["obra"]!,
      valorCents: cents(row["valor anunciado"]!),
      locais: [printedMarrazes],
    }),
  );
}

function loteOf(concurso: Concurso, numero: number) {
  const found = concurso.props.lotes.find((each) => each.numero === numero);

  if (found === undefined) throw new Error(`The concurso has no lote ${numero}.`);

  return found;
}

function categoriaNamed(name: string) {
  const found = categorias.find((categoria) => categoria.name === name);

  if (found === undefined) throw new Error("Unknown categoria: " + name);

  return found.id;
}

async function collectedOnce(world: RecolhaWorld) {
  expect(await world.collect()).toBe(0);
}

feature
  .beforeEach(() => ({ world: new RecolhaWorld() }))
  .background()
  .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(() => {
    // The recolha stores every concurso whatever its distance: the web app applies the radius.
  })
  .scenario(
    "Uma alteração junta-se ao concurso existente, atualiza os dados e marca o concurso como «Alterado»",
  )
  .given("que são 10:00 de 02/12/2026, hora de Lisboa")(({ world }: World) => {
    expect(lisbonDate(world.clock.now())).toBe("2026-12-02");
  })
  .and("que a recolha de 25/11/2026 já guardou o anúncio de empreitada 1001/2026:")(
    async ({ world }: World, { table }) => {
      const given = fields(table);

      await world.holds(
        [
          moinho("1001/2026", "2026-11-25", {
            titulo: given.get("designação do contrato"),
            deadline: deadlineOf(given.get("prazo para apresentação")),
            lotes: [
              lote({
                locais: [printedLocal(given.get("local de execução"))],
                valorCents: cents(given.get("preço base s/IVA")),
              }),
            ],
          }),
        ],
        earlierRun,
      );
    },
  )
  .and(
    "que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 2002/2026 que altera 1001/2026:",
  )(({ world }: World, { table }) => {
    const given = fields(table);

    world.publish("2002/2026", {
      kind: "empreitada",
      anuncio: moinho("2002/2026", "2026-12-02", {
        titulo: given.get("designação do contrato"),
        deadline: deadlineOf(given.get("prazo para apresentação")),
        alters: altering("1001/2026", "2026-11-25"),
        motivo: given.get("motivo da alteração"),
        descricaoAlteracoes: given.get("descrição das alterações"),
        lotes: [
          lote({
            locais: [printedLocal(given.get("local de execução"))],
            valorCents: cents(given.get("preço base s/IVA")),
          }),
        ],
      }),
    });
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then("o Prumod tem um só concurso «Requalificação do Moinho» marcado como «Alterado»")(
    ({ world }: World) => {
      const concurso = concursoTitled(world, "Requalificação do Moinho");

      expect(world.concursos.all()).toHaveLength(1);
      expect(concurso.props.alterado).toBe(true);

      return { concurso };
    },
  )
  .and(
    "o concurso tem data de publicação «25/11/2026», prazo de entrega «15/12/2026 17:00» e estado «Aberto»",
  )(({ world, concurso }) => {
    expect(concurso.props.publicationDate).toBe(isoDate("25/11/2026"));
    expect(concurso.props.deadline).toEqual(deadlineOf("15/12/2026 17:00"));
    // «Aberto»: the deadline is ahead of the clock and nothing cancels the concurso.
    expect(concurso.props.deadline!.getTime()).toBeGreaterThan(world.clock.now().getTime());
    expect(concurso.props.intencaoCancelamento).toBe(false);
  })
  .and("o lote 1 do concurso tem o valor anunciado «215 000,00 €»")(({ concurso }) => {
    expect(loteOf(concurso, 1).valorCents).toBe(cents("215 000,00 €"));
  })
  .and(
    "o concurso tem os anúncios 1001/2026 e 2002/2026, com o 2002/2026 como anúncio atual, motivo «Prorrogação do prazo» e descrição «Novo prazo de entrega»",
  )(({ concurso }) => {
    const [first, second] = concurso.props.anuncios;

    expect(concurso.props.anuncios.map((anuncio) => anuncio.numero)).toEqual([
      "1001/2026",
      "2002/2026",
    ]);
    expect(concurso.props.anuncios.filter((anuncio) => anuncio.isCurrent)).toEqual([second]);
    expect(second).toMatchObject({
      motivo: "Prorrogação do prazo",
      descricaoAlteracoes: "Novo prazo de entrega",
      altersAnuncioId: first!.id,
    });
  })
  .scenario("Numa cadeia de alterações, os dados do concurso vêm do anúncio mais recente da cadeia")
  .given(
    "que a recolha já guardou o concurso «Requalificação do Moinho» com o anúncio 1001/2026 (25/11/2026) alterado pelo 2002/2026 (01/12/2026, prazo 15/12/2026 17:00)",
  )(async ({ world }: World) => {
    await world.holds(
      [
        moinho("1001/2026", "2026-11-25"),
        moinho("2002/2026", "2026-12-01", {
          alters: altering("1001/2026", "2026-11-25"),
          deadline: deadlineOf("15/12/2026 17:00"),
        }),
      ],
      earlierRun,
    );
  })
  .and(
    "que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 2003/2026 que altera 2002/2026 com prazo de entrega «22/12/2026 17:00»",
  )(({ world }: World) => {
    world.publish("2003/2026", {
      kind: "empreitada",
      anuncio: moinho("2003/2026", "2026-12-02", {
        alters: altering("2002/2026", "2026-12-01"),
        deadline: deadlineOf("22/12/2026 17:00"),
      }),
    });
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then("o concurso «Requalificação do Moinho» tem prazo de entrega «22/12/2026 17:00»")(
    ({ world }: World) => {
      const concurso = concursoTitled(world, "Requalificação do Moinho");

      expect(concurso.props.deadline).toEqual(deadlineOf("22/12/2026 17:00"));

      return { concurso };
    },
  )
  .and("o anúncio atual do concurso é 2003/2026")(({ concurso }) => {
    expect(concurso.props.anuncios.find((anuncio) => anuncio.isCurrent)?.numero).toBe("2003/2026");
  })
  .and("o concurso lista os anúncios 1001/2026, 2002/2026 e 2003/2026 por esta ordem")(
    ({ concurso }) => {
      expect(concurso.props.anuncios.map((anuncio) => anuncio.numero)).toEqual([
        "1001/2026",
        "2002/2026",
        "2003/2026",
      ]);
    },
  )
  .scenario(
    "Uma alteração cujo anúncio alterado não existe cria o concurso com entrada só de cabeçalho para o anterior",
  )
  .given(
    "que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 2002/2026 que altera o anúncio desconhecido 1001/2026 de 25/11/2026:",
  )(({ world }: World, { table }) => {
    const given = fields(table);

    world.publish("2002/2026", {
      kind: "empreitada",
      anuncio: moinho("2002/2026", "2026-12-02", {
        titulo: given.get("designação do contrato"),
        deadline: deadlineOf(given.get("prazo para apresentação")),
        alters: altering("1001/2026", "2026-11-25"),
        motivo: given.get("motivo da alteração"),
        lotes: [lote({ locais: [printedLocal(given.get("local de execução"))] })],
      }),
    });
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then("o Prumod tem o concurso «Requalificação do Moinho» marcado como «Alterado»")(
    ({ world }: World) => {
      const concurso = concursoTitled(world, "Requalificação do Moinho");

      expect(concurso.props.alterado).toBe(true);

      return { concurso };
    },
  )
  .and("o concurso tem data de publicação «25/11/2026»")(({ concurso }) => {
    expect(concurso.props.publicationDate).toBe(isoDate("25/11/2026"));
  })
  .and(
    "o concurso tem o anúncio 1001/2026 de 25/11/2026 sem ligação, seguido do anúncio 2002/2026 como anúncio atual",
  )(({ concurso }) => {
    const [header, current] = concurso.props.anuncios;

    expect(concurso.props.anuncios).toHaveLength(2);
    expect(header).toMatchObject({
      numero: "1001/2026",
      publicationDate: "2026-11-25",
      link: null,
      collectedAt: null,
      isCurrent: false,
    });
    expect(current).toMatchObject({ numero: "2002/2026", isCurrent: true });
  })
  .scenario(
    "Um anúncio original que chega depois da alteração completa a proveniência sem substituir os dados atuais",
  )
  .given(
    "que o Prumod tem o concurso «Requalificação do Moinho» criado pela alteração 2002/2026 (prazo 15/12/2026 17:00, valor 215 000,00 €) com entrada só de cabeçalho para 1001/2026 de 25/11/2026",
  )(async ({ world }: World) => {
    await world.holds(
      [
        moinho("2002/2026", "2026-12-02", {
          alters: altering("1001/2026", "2026-11-25"),
          deadline: deadlineOf("15/12/2026 17:00"),
          lotes: [lote({ locais: [printedMarrazes], valorCents: cents("215 000,00 €") })],
        }),
      ],
      earlierRun,
    );
  })
  .and(
    "que a recolha lê agora o anúncio original 1001/2026 de 25/11/2026 (prazo 01/12/2026 17:00, valor 200 000,00 €) com a sua ligação ao Diário da República",
  )(({ world }: World) => {
    world.publish("1001/2026", {
      kind: "empreitada",
      anuncio: moinho("1001/2026", "2026-11-25", {
        deadline: deadlineOf("01/12/2026 17:00"),
        lotes: [lote({ locais: [printedMarrazes], valorCents: cents("200 000,00 €") })],
      }),
    });
  })
  .when("a recolha processa o anúncio 1001/2026")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then("o concurso «Requalificação do Moinho» mantém o anúncio 2002/2026 como anúncio atual")(
    ({ world }: World) => {
      const concurso = concursoTitled(world, "Requalificação do Moinho");

      expect(concurso.props.anuncios.find((anuncio) => anuncio.isCurrent)?.numero).toBe(
        "2002/2026",
      );

      return { concurso };
    },
  )
  .and(
    "o concurso mantém o prazo de entrega «15/12/2026 17:00» e o valor anunciado «215 000,00 €» no lote 1",
  )(({ concurso }) => {
    expect(concurso.props.deadline).toEqual(deadlineOf("15/12/2026 17:00"));
    expect(loteOf(concurso, 1).valorCents).toBe(cents("215 000,00 €"));
  })
  .and("o anúncio 1001/2026 passa a ter a sua ligação ao Diário da República")(
    ({ world, concurso }) => {
      const entry = concurso.props.anuncios.find((anuncio) => anuncio.numero === "1001/2026");

      expect(entry?.link).toBe(world.source.linkOf(idIncmOf("1001/2026")));
      expect(entry?.link).toMatch(/^https:\/\/files\.diariodarepublica\.pt\//);
    },
  )
  .scenario("Repetir a recolha de uma alteração não duplica o anúncio nem os lotes")
  .given(
    "que o Prumod já tem o concurso «Requalificação do Moinho» com o anúncio 1001/2026 e a alteração 2002/2026",
  )(async ({ world }: World) => {
    await world.holds(
      [
        moinho("1001/2026", "2026-11-25"),
        moinho("2002/2026", "2026-12-02", { alters: altering("1001/2026", "2026-11-25") }),
      ],
      earlierRun,
    );
  })
  .and("o Diário da República continua a publicar o anúncio 2002/2026 em 02/12/2026")(
    async ({ world }: World) => {
      world.publish("2002/2026", {
        kind: "empreitada",
        anuncio: moinho("2002/2026", "2026-12-02", { alters: altering("1001/2026", "2026-11-25") }),
      });

      expect((await world.source.listToday()).items.map((item) => item.identificacao)).toContain(
        idIncmOf("2002/2026"),
      );
    },
  )
  .when("a recolha de 02/12/2026 corre outra vez")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then("o concurso «Requalificação do Moinho» mantém exatamente 2 anúncios e 1 lote")(
    ({ world }: World) => {
      const concurso = concursoTitled(world, "Requalificação do Moinho");

      expect(world.concursos.all()).toHaveLength(1);
      expect(concurso.props.anuncios).toHaveLength(2);
      expect(concurso.props.lotes).toHaveLength(1);
    },
  )
  .scenario(
    "Uma alteração com motivo «Intenção de cancelamento» coloca o concurso nesse estado, mesmo com prazo por vencer",
  )
  .given("que são 10:00 de 02/12/2026, hora de Lisboa")(({ world }: World) => {
    expect(lisbonDate(world.clock.now())).toBe("2026-12-02");
  })
  .and(
    "que a recolha de 25/11/2026 já guardou o concurso «Pavilhão Desportivo» do anúncio 1001/2026 com prazo de entrega «14/12/2026 17:00»",
  )(async ({ world }: World) => {
    await world.holds(
      [
        moinho("1001/2026", "2026-11-25", {
          titulo: "Pavilhão Desportivo",
          deadline: deadlineOf("14/12/2026 17:00"),
        }),
      ],
      earlierRun,
    );
  })
  .and(
    "que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 2002/2026 que altera 1001/2026 com prazo de entrega «14/12/2026 17:00» e motivo «Intenção de cancelamento»",
  )(({ world }: World) => {
    world.publish("2002/2026", {
      kind: "empreitada",
      anuncio: moinho("2002/2026", "2026-12-02", {
        titulo: "Pavilhão Desportivo",
        deadline: deadlineOf("14/12/2026 17:00"),
        alters: altering("1001/2026", "2026-11-25"),
        motivo: "Intenção de cancelamento",
      }),
    });
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then("o concurso «Pavilhão Desportivo» fica marcado como «Alterado»")(({ world }: World) => {
    const concurso = concursoTitled(world, "Pavilhão Desportivo");

    expect(concurso.props.alterado).toBe(true);

    return { concurso };
  })
  .and("o concurso «Pavilhão Desportivo» fica com o estado «Intenção de cancelamento»")(
    ({ world, concurso }) => {
      // The estado wins over the deadline, which is still ahead of the clock.
      expect(concurso.props.intencaoCancelamento).toBe(true);
      expect(concurso.props.deadline!.getTime()).toBeGreaterThan(world.clock.now().getTime());
    },
  )
  .but("o lote 1 do concurso não fica marcado com aviso ⚠")(({ concurso }) => {
    expect(avisosOf(concurso, loteOf(concurso, 1))).toEqual([]);
  })
  .scenario(
    "Os lotes de uma alteração associam-se pelo número do lote e mantêm a sua identidade, mesmo noutra ordem",
  )
  .given(
    "que o Prumod tem o concurso «Reabilitação de Escolas» do anúncio 1001/2026 com os lotes:",
  )(async ({ world }: World, { table }) => {
    const before = await world.holds(
      [
        moinho("1001/2026", "2026-11-25", {
          titulo: "Reabilitação de Escolas",
          lotes: lotesOf(table),
        }),
      ],
      earlierRun,
    );

    return { before };
  })
  .and(
    "que o Diário da República publicou em 02/12/2026 a alteração 2002/2026 a 1001/2026 com os lotes por esta ordem:",
  )(({ world }: World, { table }) => {
    world.publish("2002/2026", {
      kind: "empreitada",
      anuncio: moinho("2002/2026", "2026-12-02", {
        titulo: "Reabilitação de Escolas",
        alters: altering("1001/2026", "2026-11-25"),
        lotes: lotesOf(table),
      }),
    });
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then(
    "o lote 1 mantém a sua identidade de lote e passa a ter a obra «Escola Norte revista» e o valor «110 000,00 €»",
  )(({ world, before }: World & { before: Concurso }) => {
    const concurso = concursoTitled(world, "Reabilitação de Escolas");

    expect(loteOf(concurso, 1)).toMatchObject({
      id: loteOf(before, 1).id,
      obra: "Escola Norte revista",
      valorCents: cents("110 000,00 €"),
    });

    return { concurso };
  })
  .and(
    "o lote 2 mantém a sua identidade de lote e passa a ter a obra «Escola Sul revista» e o valor «220 000,00 €»",
  )(({ concurso, before }: { concurso: Concurso; before: Concurso }) => {
    expect(loteOf(concurso, 2)).toMatchObject({
      id: loteOf(before, 2).id,
      obra: "Escola Sul revista",
      valorCents: cents("220 000,00 €"),
    });
  })
  .but("o concurso não fica marcado com ⚠ «Lotes alterados no anúncio»")(
    ({ concurso }: { concurso: Concurso }) => {
      expect(concurso.props.lotesAlterados).toBe(false);
    },
  )
  .scenario(
    "Um concurso sem lotes tem o lote 1 implícito, que se associa a LOT-0001 numa alteração mantendo a identidade",
  )
  .given(
    "que o Prumod tem o concurso sem lotes «Requalificação do Moinho» do anúncio 1001/2026 com o lote 1 implícito",
  )(async ({ world }: World) => {
    const before = await world.holds([moinho("1001/2026", "2026-11-25")], earlierRun);

    return { before };
  })
  .and(
    "que o Diário da República publicou em 02/12/2026 a alteração 2002/2026 a 1001/2026 com o lote «LOT-0001» e o valor «215 000,00 €»",
  )(({ world }: World) => {
    world.publish("2002/2026", {
      kind: "empreitada",
      anuncio: moinho("2002/2026", "2026-12-02", {
        alters: altering("1001/2026", "2026-11-25"),
        lotes: [
          lote({
            numero: loteNumeroOf("LOT-0001"),
            locais: [printedMarrazes],
            valorCents: cents("215 000,00 €"),
          }),
        ],
      }),
    });
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then(
    "o concurso «Requalificação do Moinho» mantém 1 lote com a mesma identidade de lote e o valor «215 000,00 €»",
  )(({ world, before }: World & { before: Concurso }) => {
    const concurso = concursoTitled(world, "Requalificação do Moinho");
    const only = single(concurso.props.lotes);

    expect(only.id).toBe(single(before.props.lotes).id);
    expect(only.valorCents).toBe(cents("215 000,00 €"));

    return { concurso };
  })
  .but("o concurso não fica marcado com ⚠ «Lotes alterados no anúncio»")(
    ({ concurso }: { concurso: Concurso }) => {
      expect(concurso.props.lotesAlterados).toBe(false);
    },
  )
  .scenario(
    "Uma alteração com um novo número de lote acrescenta esse lote e marca «Lotes alterados no anúncio»",
  )
  .given(
    "que o Prumod tem o concurso «Reabilitação de Escolas» do anúncio 1001/2026 com o lote «LOT-0001»",
  )(async ({ world }: World) => {
    const before = await world.holds(
      [moinho("1001/2026", "2026-11-25", { titulo: "Reabilitação de Escolas" })],
      earlierRun,
    );

    return { before };
  })
  .and(
    "que o Diário da República publicou em 02/12/2026 a alteração 2002/2026 a 1001/2026 com os lotes «LOT-0001» e «LOT-0002»",
  )(({ world }: World) => {
    world.publish("2002/2026", {
      kind: "empreitada",
      anuncio: moinho("2002/2026", "2026-12-02", {
        titulo: "Reabilitação de Escolas",
        alters: altering("1001/2026", "2026-11-25"),
        lotes: [1, 2].map((numero) => lote({ numero, locais: [printedMarrazes] })),
      }),
    });
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then("o concurso «Reabilitação de Escolas» tem os lotes 1 e 2")(({ world }: World) => {
    const concurso = concursoTitled(world, "Reabilitação de Escolas");

    expect(concurso.props.lotes.map((each) => each.numero)).toEqual([1, 2]);

    return { concurso };
  })
  .and("o lote 1 mantém a sua identidade de lote")(
    ({ concurso, before }: { concurso: Concurso; before: Concurso }) => {
      expect(loteOf(concurso, 1).id).toBe(loteOf(before, 1).id);
    },
  )
  .and("o concurso fica marcado com ⚠ «Lotes alterados no anúncio»")(
    ({ concurso }: { concurso: Concurso }) => {
      expect(avisosOf(concurso, loteOf(concurso, 1))).toContain("Lotes alterados no anúncio");
    },
  )
  .scenario(
    "Uma alteração em que falta um lote mantém o lote anterior e marca «Lotes alterados no anúncio»",
  )
  .given(
    "que o Prumod tem o concurso «Reabilitação de Escolas» do anúncio 1001/2026 com os lotes «LOT-0001» e «LOT-0002»",
  )(async ({ world }: World) => {
    const before = await world.holds(
      [
        moinho("1001/2026", "2026-11-25", {
          titulo: "Reabilitação de Escolas",
          lotes: [
            lote({ numero: 1, locais: [printedMarrazes], obra: "Escola Norte" }),
            lote({ numero: 2, locais: [printedMarrazes], obra: "Escola Sul" }),
          ],
        }),
      ],
      earlierRun,
    );

    return { before };
  })
  .and(
    "que o Diário da República publicou em 02/12/2026 a alteração 2002/2026 a 1001/2026 apenas com o lote «LOT-0001»",
  )(({ world }: World) => {
    world.publish("2002/2026", {
      kind: "empreitada",
      anuncio: moinho("2002/2026", "2026-12-02", {
        titulo: "Reabilitação de Escolas",
        alters: altering("1001/2026", "2026-11-25"),
        lotes: [lote({ numero: 1, locais: [printedMarrazes], obra: "Escola Norte" })],
      }),
    });
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then(
    "o concurso «Reabilitação de Escolas» mantém os lotes 1 e 2 com a mesma identidade de lote",
  )(({ world, before }: World & { before: Concurso }) => {
    const concurso = concursoTitled(world, "Reabilitação de Escolas");

    expect(concurso.props.lotes.map((each) => [each.numero, each.id])).toEqual(
      before.props.lotes.map((each) => [each.numero, each.id]),
    );

    return { concurso };
  })
  .and("o lote 2 conserva os seus dados anteriores")(
    ({ concurso, before }: { concurso: Concurso; before: Concurso }) => {
      expect(loteOf(concurso, 2)).toEqual(loteOf(before, 2));
    },
  )
  .and("o concurso fica marcado com ⚠ «Lotes alterados no anúncio»")(
    ({ concurso }: { concurso: Concurso }) => {
      expect(avisosOf(concurso, loteOf(concurso, 1))).toContain("Lotes alterados no anúncio");
    },
  )
  .scenario(
    "Uma alteração que substitui um número de lote por outro mantém o anterior, acrescenta o novo e marca «Lotes alterados no anúncio»",
  )
  .given(
    "que o Prumod tem o concurso «Reabilitação de Escolas» do anúncio 1001/2026 com os lotes «LOT-0001» e «LOT-0002»",
  )(async ({ world }: World) => {
    const before = await world.holds(
      [
        moinho("1001/2026", "2026-11-25", {
          titulo: "Reabilitação de Escolas",
          lotes: [1, 2].map((numero) => lote({ numero, locais: [printedMarrazes] })),
        }),
      ],
      earlierRun,
    );

    return { before };
  })
  .and(
    "que o Diário da República publicou em 02/12/2026 a alteração 2002/2026 a 1001/2026 com os lotes «LOT-0001» e «LOT-0003»",
  )(({ world }: World) => {
    world.publish("2002/2026", {
      kind: "empreitada",
      anuncio: moinho("2002/2026", "2026-12-02", {
        titulo: "Reabilitação de Escolas",
        alters: altering("1001/2026", "2026-11-25"),
        lotes: [1, 3].map((numero) => lote({ numero, locais: [printedMarrazes] })),
      }),
    });
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then("o concurso «Reabilitação de Escolas» tem os lotes 1, 2 e 3")(({ world }: World) => {
    const concurso = concursoTitled(world, "Reabilitação de Escolas");

    expect(concurso.props.lotes.map((each) => each.numero)).toEqual([1, 2, 3]);

    return { concurso };
  })
  .and("os lotes 1 e 2 mantêm a sua identidade de lote")(
    ({ concurso, before }: { concurso: Concurso; before: Concurso }) => {
      expect(loteOf(concurso, 1).id).toBe(loteOf(before, 1).id);
      expect(loteOf(concurso, 2).id).toBe(loteOf(before, 2).id);
    },
  )
  .and("o concurso fica marcado com ⚠ «Lotes alterados no anúncio»")(
    ({ concurso }: { concurso: Concurso }) => {
      expect(avisosOf(concurso, loteOf(concurso, 1))).toContain("Lotes alterados no anúncio");
    },
  )
  .scenario(
    "A recolha guarda os anúncios com casos raros de localização ou dados em falta com o respetivo ⚠, sem os deixar por ler",
  )
  .given(
    "que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 28460/2026 em que <caso>",
  )(({ world }: World, { rawExample }) => {
    const rare = {
      "o lote indica vários locais de execução": {
        lotes: [
          lote({
            locais: [
              {
                distrito: "Setúbal",
                concelho: "Alcácer do Sal",
                freguesia: "Freguesia de Santa Susana",
              },
              {
                distrito: "Setúbal",
                concelho: "Alcácer do Sal",
                freguesia: "Freguesia de Alcácer do Sal (Santiago)",
              },
            ],
          }),
        ],
      },
      "o lote indica um concelho que a CAOP não tem": {
        lotes: [
          lote({ locais: [{ distrito: "Aveiro", concelho: "Atlântida", freguesia: "Todas" }] }),
        ],
      },
      "o lote não indica o preço base": { lotes: [lote({ valorCents: null })] },
      "o concurso não indica o prazo de entrega": { deadline: null },
    } satisfies Record<string, Partial<ParsedAnuncio>>;

    const overrides = new Map<string, Partial<ParsedAnuncio>>(Object.entries(rare)).get(
      rawExample.caso!,
    );

    if (overrides === undefined) throw new Error("Unknown caso: " + rawExample.caso);

    world.publish("28460/2026", {
      kind: "empreitada",
      anuncio: empreitada("28460/2026", overrides),
    });
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then("o Prumod tem o concurso do anúncio 28460/2026")(async ({ world }: World) => {
    const concurso = await world.concursoWith("28460/2026");

    expect(concurso).toBeDefined();

    return { concurso: concurso! };
  })
  .and("o lote 1 do concurso tem o aviso ⚠ «<motivo>»")(
    ({ concurso }: { concurso: Concurso }, { rawExample }) => {
      expect(avisosOf(concurso, loteOf(concurso, 1))).toEqual([rawExample.motivo]);
    },
  )
  .but("a recolha de 02/12/2026 não tem o anúncio 28460/2026 por ler")(async ({ world }: World) => {
    expect((await world.recolhas.findItem("dr", idIncmOf("28460/2026")))?.status).toBe(
      "empreitada",
    );
    expect(await world.recolhas.porLerReasons("2026-12-02")).toEqual([]);
  })
  .scenario(
    "Quando a tabela de prefixos CPV muda, a recolha seguinte recalcula a categoria do CPV dos lotes existentes",
  )
  .given(
    "que o Prumod tem o lote 1 do concurso «Obra de teste» com o CPV «45453000» e a categoria do CPV «Por classificar»",
  )(async ({ world }: World) => {
    const concurso = await world.holds(
      [empreitada("1001/2026", { titulo: "Obra de teste", lotes: [lote({ cpv: "45453000" })] })],
      earlierRun,
    );

    // The recolha before the change ran with the table as it was.
    await collectedOnce(world);
    expect(loteOf(concurso, 1)).toMatchObject({ cpv: "45453000", categoriaCpv: null });
  })
  .and(
    "que a tabela de prefixos CPV foi atualizada de modo que o prefixo «45453000» passa a corresponder a «Edifícios e património construído»",
  )(({ world }: World) => {
    world.useCpvTable(
      new CpvTable([
        ...cpvPrefixTable,
        {
          prefix: "45453000",
          categoria: categoriaNamed("Edifícios e património construído"),
          label: "Obras de revisão geral e reparação",
        },
      ]),
    );
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    await collectedOnce(world);
  })
  .then(
    "o lote 1 do concurso «Obra de teste» passa a ter a categoria do CPV «Edifícios e património construído»",
  )(({ world }: World) => {
    const concurso = concursoTitled(world, "Obra de teste");

    expect(loteOf(concurso, 1).categoriaCpv).toBe(
      categoriaNamed("Edifícios e património construído"),
    );
  })
  .scenario(
    "A repetição de anúncios por ler lê e junta os anúncios pendentes até não restar nenhum por ler",
  )
  .given(
    "que a recolha de 01/12/2026 guardou o concurso do anúncio 1001/2026 e deixou por ler os anúncios 2002/2026 (alteração a 1001/2026) e 28460/2026 (lote com vários locais)",
  )(async ({ world }: World) => {
    await world.holds([moinho("1001/2026", "2026-11-25")], earlierRun);
    await world.leaveUnread(
      "2002/2026",
      "alteracao",
      "2026-12-01",
      moinho("2002/2026", "2026-12-01", { alters: altering("1001/2026", "2026-11-25") }),
    );
    await world.leaveUnread(
      "28460/2026",
      "variosLocais",
      "2026-12-01",
      empreitada("28460/2026", {
        publicationDate: "2026-12-01",
        lotes: [
          lote({
            locais: [
              {
                distrito: "Setúbal",
                concelho: "Alcácer do Sal",
                freguesia: "Freguesia de Santa Susana",
              },
              {
                distrito: "Setúbal",
                concelho: "Alcácer do Sal",
                freguesia: "Freguesia de Alcácer do Sal (Santiago)",
              },
            ],
          }),
        ],
      }),
    );
  })
  .when("corre a repetição dos anúncios por ler")(async ({ world }: World) => {
    // state verification
    expect(await world.replay()).toBe(0);
  })
  .then("o concurso do anúncio 1001/2026 fica marcado como «Alterado» com o anúncio 2002/2026")(
    async ({ world }: World) => {
      const concurso = await world.concursoWith("1001/2026");

      expect(concurso?.props.alterado).toBe(true);
      expect(concurso?.hasAnuncio("dr", idIncmOf("2002/2026"))).toBe(true);
      expect(world.concursos.all()).toHaveLength(2);
    },
  )
  .and("o Prumod tem o concurso do anúncio 28460/2026 com ⚠ «Vários locais»")(
    async ({ world }: World) => {
      const concurso = await world.concursoWith("28460/2026");

      expect(avisosOf(concurso!, loteOf(concurso!, 1))).toEqual(["Vários locais"]);
    },
  )
  .and("não resta nenhum anúncio por ler")(async ({ world }: World) => {
    expect(await world.recolhas.listPorLer()).toEqual([]);
  })
  .run({ includeTags: ["@backend"] });
