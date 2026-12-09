import { categorias } from "@prumod/shared/categorias";
import { expect } from "vitest";
import { feature } from "../../../../features/recolha/empreitadas-only.feature";
import { lisbonWallTime } from "../../src/modules/recolha/recolha";
import type { AnuncioRead, Concurso } from "../../src/modules/recolha/recolha";
import { expectContentFreeAlert } from "../support/alerts";
import { cents, empreitada, fields, idIncmOf, isoDate, lote } from "../support/anuncios";
import { estadoNamed, RecolhaWorld } from "../support/recolhaWorld";

// High-value unit tests: CollectAnunciosUseCase through runRecolha, with the in-memory repositories
// and the fixture anúncio source. apps/collector/tests/system/ binds the @system scenario again,
// end to end, and the one scenario that needs a real database.

type World = { world: RecolhaWorld };

function readOf(caso: string): AnuncioRead {
  const numero = "28460/2026";

  switch (caso) {
    case "é de empreitada e altera o anúncio 27310/2026":
      return {
        kind: "empreitada",
        anuncio: empreitada(numero, {
          alters: {
            identificacao: idIncmOf("27310/2026"),
            numero: "27310/2026",
            publicationDate: "2026-11-18",
          },
        }),
      };
    case "é de empreitada e tem um lote em vários locais":
      return {
        kind: "empreitada",
        anuncio: empreitada(numero, {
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
      };
    case "é de empreitada e tem um lote num concelho que a CAOP não tem":
      return {
        kind: "empreitada",
        anuncio: empreitada(numero, {
          lotes: [
            lote({ locais: [{ distrito: "Aveiro", concelho: "Atlântida", freguesia: "Todas" }] }),
          ],
        }),
      };
    case "é de empreitada e não tem nenhum lote":
      return { kind: "empreitada", anuncio: empreitada(numero, { lotes: [] }) };
    default:
      throw new Error("Unknown case: " + caso);
  }
}

function single<T>(items: readonly T[]): T {
  expect(items).toHaveLength(1);

  return items[0]!;
}

function concursoTitled(world: RecolhaWorld, titulo: string): Concurso {
  return single(world.concursos.all().filter((concurso) => concurso.props.titulo === titulo));
}

function deadlineOf(text: string) {
  const [date, time] = text.split(" ");
  const [day, month, year] = (date ?? "").split("/").map(Number);
  const [hour, minute] = (time ?? "").split(":").map(Number);

  return lisbonWallTime(year!, month!, day!, hour!, minute!).getOrThrow();
}

async function collectOnce(world: RecolhaWorld, numero: string, read: AnuncioRead) {
  world.publish(numero, read);
  expect(await world.collect()).toBe(0);
}

feature
  .beforeEach(() => ({ world: new RecolhaWorld() }))
  .scenario("A recolha guarda os concursos de empreitadas e deixa de fora os outros contratos")
  .given("que o Diário da República publicou em 02/12/2026 os anúncios:")(
    ({ world }: World, { table }) => {
      for (const row of table) {
        const numero = row["anúncio"]!;

        world.publish(
          numero,
          row["tipo de contrato"] === "Empreitada de Obras Públicas"
            ? {
                kind: "empreitada",
                anuncio: empreitada(numero, { titulo: row["designação do contrato"]! }),
              }
            : { kind: "outroContrato" },
        );
      }
    },
  )
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // result verification
    expect(await world.collect()).toBe(0);
  })
  .then(
    "o Prumod tem o concurso «Empreitada: Reabilitação e Ampliação da Escola Básica de Madail»",
  )(({ world }: World) => {
    concursoTitled(world, "Empreitada: Reabilitação e Ampliação da Escola Básica de Madail");
  })
  .but("o Prumod não tem os anúncios 28443/2026 e 28450/2026")(async ({ world }: World) => {
    expect(await world.concursoWith("28443/2026")).toBeUndefined();
    expect(await world.concursoWith("28450/2026")).toBeUndefined();
    expect(world.concursos.all()).toHaveLength(1);
  })
  .scenario("Um concurso recolhido guarda os dados do anúncio e a ligação, sem o PDF")
  .given("que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 28442/2026:")(
    ({ world }: World, { table }) => {
      const given = fields(table);
      const [distrito, concelho, ...freguesia] = given.get("local de execução").split(", ");

      world.publish("28442/2026", {
        kind: "empreitada",
        anuncio: empreitada("28442/2026", {
          entidade: { designacao: given.get("entidade adjudicante"), nipcRaw: "506302970" },
          titulo: given.get("designação do contrato"),
          deadline: deadlineOf(given.get("prazo para apresentação")),
          lotes: [
            lote({
              locais: [
                { distrito: distrito!, concelho: concelho!, freguesia: freguesia.join(", ") },
              ],
              cpv: given.get("vocabulário principal"),
              valorCents: cents(given.get("preço base s/IVA")),
              prazoExecucaoDias: Number.parseInt(given.get("prazo de execução"), 10),
            }),
          ],
        }),
      });
    },
  )
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(0);
  })
  .then(
    "o Prumod tem o concurso «Empreitada: Reabilitação e Ampliação da Escola Básica de Madail»:",
  )(({ world }: World, { table }) => {
    const expected = fields(table);

    const concurso = concursoTitled(
      world,
      "Empreitada: Reabilitação e Ampliação da Escola Básica de Madail",
    );

    expect(concurso.props.entidade.designacao).toBe(expected.get("entidade adjudicante"));
    expect(concurso.props.publicationDate).toBe(isoDate(expected.get("data de publicação")));
    expect(concurso.props.deadline).toEqual(deadlineOf(expected.get("prazo de entrega")));

    return { concurso };
  })
  .and("o concurso tem um só lote, o lote 1:")(({ world, concurso }, { table }) => {
    const expected = fields(table);
    const only = single(concurso.props.lotes);

    expect(only.numero).toBe(1);
    expect(world.places.get(only.place.placeId ?? "")?.name).toBe(expected.get("folha de local"));
    expect(only.cpv).toBe(expected.get("CPV"));
    expect(only.categoriaCpv).toBe(
      categorias.find((categoria) => categoria.name === expected.get("categoria do CPV"))?.id,
    );
    expect(only.valorCents).toBe(cents(expected.get("valor anunciado")));
    expect(only.prazoExecucaoDias).toBe(Number.parseInt(expected.get("prazo de execução"), 10));
  })
  .and("o concurso tem o anúncio 28442/2026, com a sua ligação ao Diário da República")(
    ({ world, concurso }) => {
      const anuncio = single(concurso.props.anuncios);

      expect(anuncio.numero).toBe("28442/2026");
      expect(anuncio.link).toBe(world.source.linkOf(idIncmOf("28442/2026")));
      expect(anuncio.link).toMatch(/^https:\/\/files\.diariodarepublica\.pt\//);
    },
  )
  .but("o Prumod não guarda o PDF do anúncio")(({ concurso }) => {
    // The fixture source hands over parsed data only; the system test checks a real PDF's bytes.
    const { anuncios, lotes, entidade } = concurso.props;

    const values = [concurso.props, entidade, ...anuncios, ...lotes].flatMap((each) =>
      Object.values(each),
    );

    expect(values.some((value) => ArrayBuffer.isView(value) || value instanceof ArrayBuffer)).toBe(
      false,
    );
    expect(JSON.stringify(concurso.props)).not.toContain("%PDF");
  })
  .scenario("Repetir a recolha não duplica um concurso")
  .given("que a recolha de 02/12/2026 já guardou o concurso do anúncio de empreitada 28442/2026")(
    async ({ world }: World) => {
      await collectOnce(world, "28442/2026", {
        kind: "empreitada",
        anuncio: empreitada("28442/2026"),
      });
    },
  )
  .and("o Diário da República continua a publicar o anúncio 28442/2026 em 02/12/2026")(
    async ({ world }: World) => {
      const listed = await world.source.listToday();

      expect(listed.items.map((item) => item.identificacao)).toContain(idIncmOf("28442/2026"));
    },
  )
  .when("a recolha de 02/12/2026 corre outra vez")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(0);
  })
  .then("o Prumod tem um só concurso com o anúncio 28442/2026")(async ({ world }: World) => {
    const concurso = single(
      world.concursos.all().filter((each) => each.hasAnuncio("dr", idIncmOf("28442/2026"))),
    );

    expect(single(concurso.props.anuncios).numero).toBe("28442/2026");

    return { concurso };
  })
  .and("esse concurso tem um só lote")(({ concurso }) => {
    single(concurso.props.lotes);
  })
  .scenario("Um anúncio de outro contrato não se volta a ler")
  .given("que a recolha de 02/12/2026 já leu o anúncio 28443/2026, de aquisição de bens móveis")(
    async ({ world }: World) => {
      await collectOnce(world, "28443/2026", { kind: "outroContrato" });
      expect(world.source.readCount(idIncmOf("28443/2026"))).toBe(1);
    },
  )
  .and("o Diário da República continua a publicar o anúncio 28443/2026 em 02/12/2026")(
    async ({ world }: World) => {
      const listed = await world.source.listToday();

      expect(listed.items.map((item) => item.identificacao)).toContain(idIncmOf("28443/2026"));
    },
  )
  .when("a recolha de 02/12/2026 corre outra vez")(async ({ world }: World) => {
    // communication verification
    expect(await world.collect()).toBe(0);
  })
  .then("a recolha não lê outra vez o anúncio 28443/2026")(({ world }: World) => {
    expect(world.source.readCount(idIncmOf("28443/2026"))).toBe(1);
  })
  .and("o Prumod não tem o anúncio 28443/2026")(async ({ world }: World) => {
    expect(await world.concursoWith("28443/2026")).toBeUndefined();
  })
  .scenario("Um anúncio que a recolha ainda não junta fica por ler, com a sua ligação")
  .given("que o Diário da República publicou em 02/12/2026 o anúncio 28460/2026, que <caso>")(
    ({ world }: World, { rawExample }) => {
      world.publish("28460/2026", readOf(rawExample.caso!));
    },
  )
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(0);
  })
  .then(
    "a recolha de 02/12/2026 tem o anúncio 28460/2026 por ler, com a sua ligação ao Diário da República",
  )(async ({ world }: World) => {
    const item = await world.recolhas.findItem("dr", idIncmOf("28460/2026"));

    expect(item?.status).toBe("porLer");
    expect(item?.publicationDate).toBe("2026-12-02");
    expect(item?.link).toBe(world.source.linkOf(idIncmOf("28460/2026")));
  })
  .and("o Prumod não tem nenhum concurso com o anúncio 28460/2026")(async ({ world }: World) => {
    expect(await world.concursoWith("28460/2026")).toBeUndefined();
    expect(world.concursos.all()).toHaveLength(0);
  })
  .scenario(
    "Um anúncio que a recolha não consegue ler ou guardar fica por ler, e a recolha guarda os outros, falha e avisa",
  )
  .given(
    "que o Diário da República publicou em 02/12/2026 os anúncios de empreitada 28442/2026 e 28460/2026",
  )(({ world }: World) => {
    for (const numero of ["28442/2026", "28460/2026"])
      world.publish(numero, { kind: "empreitada", anuncio: empreitada(numero) });
  })
  .and("<problema>")(({ world }: World, { rawExample }) => {
    switch (rawExample.problema) {
      case "o anúncio 28442/2026 não se consegue ler":
        // The parser no longer finds the contract type: the source's format changed.
        world.publish("28442/2026", { kind: "unreadable", reason: "noContractType" });

        return { lastError: "noContractType" };
      case "a base de dados recusa os dados do anúncio 28442/2026":
        // PostgreSQL refuses a NUL character in text; the in-memory repository refuses it the same way.
        world.publish("28442/2026", {
          kind: "empreitada",
          anuncio: empreitada("28442/2026", {
            texto: "Anúncio de procedimento n.º 28442/2026\u0000",
          }),
        });

        return { lastError: "writeRejected 22021" };
      default:
        throw new Error("Unknown problema: " + rawExample.problema);
    }
  })
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(1);
  })
  .then(
    "a recolha de 02/12/2026 tem o anúncio 28442/2026 por ler, com a sua ligação ao Diário da República",
  )(async ({ world, lastError }) => {
    const item = await world.recolhas.findItem("dr", idIncmOf("28442/2026"));

    expect(item?.status).toBe("porLer");
    expect(item?.link).toBe(world.source.linkOf(idIncmOf("28442/2026")));
    expect(item?.lastError).toBe(lastError);
    expect(await world.concursoWith("28442/2026")).toBeUndefined();
  })
  .and("o Prumod tem o concurso do anúncio 28460/2026")(async ({ world }: World) => {
    expect(await world.concursoWith("28460/2026")).toBeDefined();
  })
  .and("a recolha de 02/12/2026 fica «falhou»")(async ({ world }: World) => {
    expect(await world.stateOf("2026-12-02")).toBe("falhou");
  })
  .and("é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio")(
    ({ world }: World) => {
      expectContentFreeAlert(world.log);
      expect(JSON.parse(world.log.at(-1)!)).toEqual({
        event: "collection_failed",
        reason: "anuncioUnreadable",
      });
    },
  )
  .scenario(
    "A recolha de uma data continua «falhou» enquanto tiver um anúncio que não conseguiu ler",
  )
  .given(
    "que a recolha de 02/12/2026 falhou porque não conseguiu ler o anúncio de empreitada 28442/2026",
  )(async ({ world }: World) => {
    world.publish("28442/2026", { kind: "unreadable", reason: "unparseableText" });
    expect(await world.collect()).toBe(1);
    expect(await world.stateOf("2026-12-02")).toBe("falhou");
    world.log.length = 0;
  })
  .when("a recolha de 02/12/2026 corre outra vez")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(1);
  })
  .then("a recolha não lê outra vez o anúncio 28442/2026")(({ world }: World) => {
    expect(world.source.readCount(idIncmOf("28442/2026"))).toBe(1);
  })
  .and("a recolha de 02/12/2026 fica «falhou»")(async ({ world }: World) => {
    expect(await world.stateOf("2026-12-02")).toBe("falhou");
  })
  .and("é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio")(
    ({ world }: World) => {
      expectContentFreeAlert(world.log);
      expect(JSON.parse(world.log.at(-1)!)).toEqual({
        event: "collection_failed",
        reason: "anuncioUnreadable",
      });
    },
  )
  .scenario("A recolha de uma data fica com o estado da sua última execução")
  .given("que o Diário da República publicou em 02/12/2026 <anúncios>")(
    ({ world }: World, { rawExample }) => {
      switch (rawExample["anúncios"]) {
        case "o anúncio de empreitada 28442/2026":
          world.publish("28442/2026", { kind: "empreitada", anuncio: empreitada("28442/2026") });
          break;
        case "só os anúncios de outros contratos 28443/2026":
          world.publish("28443/2026", { kind: "outroContrato" });
          break;
        case "nenhum anúncio":
          break;
        default:
          throw new Error("Unknown anúncios: " + rawExample["anúncios"]);
      }
    },
  )
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(0);
  })
  .then("a recolha de 02/12/2026 fica «<estado>»")(async ({ world }: World, { rawExample }) => {
    expect(await world.stateOf("2026-12-02")).toBe(estadoNamed(rawExample.estado!));
  })
  .scenario(
    "Uma recolha que não chega ao Diário da República falha, guarda os concursos já recolhidos e avisa sem conteúdo",
  )
  .given("que a recolha de 02/12/2026 já guardou o concurso do anúncio de empreitada 28442/2026")(
    async ({ world }: World) => {
      await collectOnce(world, "28442/2026", {
        kind: "empreitada",
        anuncio: empreitada("28442/2026"),
      });
    },
  )
  .and("o Diário da República não responde")(({ world }: World) => {
    world.source.stopAnswering();
  })
  .when("a recolha de 02/12/2026 corre outra vez")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(1);
  })
  .then("a recolha de 02/12/2026 fica «falhou»")(async ({ world }: World) => {
    expect(await world.stateOf("2026-12-02")).toBe("falhou");
  })
  .and("o Prumod continua a ter o concurso do anúncio 28442/2026")(async ({ world }: World) => {
    expect(await world.concursoWith("28442/2026")).toBeDefined();
  })
  .and("é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio")(
    ({ world }: World) => {
      expectContentFreeAlert(world.log);
    },
  )
  .scenario("Uma recolha que falha a meio fica «falhou», mesmo depois de uma execução que correu")
  .given("que a recolha de 02/12/2026 já correu sem concursos")(async ({ world }: World) => {
    expect(await world.collect()).toBe(0);
    expect(await world.stateOf("2026-12-02")).toBe("correuSemConcursos");
  })
  .and("o Diário da República publicou depois em 02/12/2026 o anúncio de empreitada 28442/2026")(
    ({ world }: World) => {
      world.publish("28442/2026", { kind: "empreitada", anuncio: empreitada("28442/2026") });
    },
  )
  .and("a recolha perde a ligação à base de dados ao guardar o anúncio 28442/2026")(
    ({ world }: World) => {
      // The driver's message quotes the statement and its parameters: anúncio content.
      world.concursos.failSavesWith(
        new Error(
          "fetch failed: insert into concurso values ('Empreitada: Reabilitação e Ampliação da Escola Básica de Madail', 'https://files.diariodarepublica.pt/419928442.pdf')",
        ),
      );
    },
  )
  .when("a recolha de 02/12/2026 corre outra vez")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(1);
  })
  .then("a recolha de 02/12/2026 fica «falhou»")(async ({ world }: World) => {
    expect(await world.stateOf("2026-12-02")).toBe("falhou");
    expect(await world.concursoWith("28442/2026")).toBeUndefined();
  })
  .and("é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio")(
    ({ world }: World) => {
      expectContentFreeAlert(world.log);
      expect(JSON.parse(world.log.at(-1)!)).toEqual({
        event: "collection_failed",
        reason: "unexpected",
        errorClass: "Error",
      });
    },
  )
  .scenario(
    "Uma recolha que falha ao ler a lista do Diário da República fica «falhou», mesmo depois de uma execução que correu",
  )
  .given("que a recolha de 02/12/2026 já correu sem concursos")(async ({ world }: World) => {
    expect(await world.collect()).toBe(0);
    expect(await world.stateOf("2026-12-02")).toBe("correuSemConcursos");
  })
  .and("a recolha falha por um erro inesperado ao ler a lista de anúncios do Diário da República")(
    ({ world }: World) => {
      // Not FeedUnavailable: an error the source does not expect, which could quote the feed.
      world.source.failListingWith(
        new TypeError("Cannot read the feed of https://files.diariodarepublica.pt/419928442.pdf"),
      );
    },
  )
  .when("a recolha de 02/12/2026 corre outra vez")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(1);
  })
  .then("a recolha de 02/12/2026 fica «falhou»")(async ({ world }: World) => {
    expect(await world.stateOf("2026-12-02")).toBe("falhou");
  })
  .and("é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio")(
    ({ world }: World) => {
      expectContentFreeAlert(world.log);
      expect(JSON.parse(world.log.at(-1)!)).toEqual({
        event: "collection_failed",
        reason: "unexpected",
        errorClass: "TypeError",
      });
    },
  )
  .scenario(
    "Um anúncio que o Diário da República não entrega por agora fica para a recolha seguinte, e a recolha guarda os outros",
  )
  .given(
    "que o Diário da República publicou em 02/12/2026 os anúncios de empreitada 28442/2026 e 28460/2026",
  )(({ world }: World) => {
    for (const numero of ["28442/2026", "28460/2026"])
      world.publish(numero, { kind: "empreitada", anuncio: empreitada(numero) });
  })
  .and("o Diário da República não entrega por agora o PDF do anúncio 28442/2026")(
    ({ world }: World) => {
      world.publish("28442/2026", { kind: "unavailable" });
    },
  )
  .when("a recolha de 02/12/2026 corre")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(1);
  })
  .then("a recolha de 02/12/2026 fica «falhou»")(async ({ world }: World) => {
    expect(await world.stateOf("2026-12-02")).toBe("falhou");
  })
  .and("o Prumod tem o concurso do anúncio 28460/2026")(async ({ world }: World) => {
    expect(await world.concursoWith("28460/2026")).toBeDefined();
  })
  .but("a recolha de 02/12/2026 não tem o anúncio 28442/2026 por ler")(async ({ world }: World) => {
    expect(await world.recolhas.findItem("dr", idIncmOf("28442/2026"))).toBeUndefined();
    expect(await world.concursoWith("28442/2026")).toBeUndefined();
  })
  .and("é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio")(
    ({ world }: World) => {
      expectContentFreeAlert(world.log);
      expect(JSON.parse(world.log.at(-1)!)).toEqual({
        event: "collection_failed",
        reason: "anuncioUnavailable",
      });
    },
  )
  .scenario("A recolha seguinte lê outra vez o anúncio que o Diário da República não entregou")
  .given(
    "que a recolha de 02/12/2026 falhou porque o Diário da República não entregou o PDF do anúncio de empreitada 28442/2026",
  )(async ({ world }: World) => {
    world.publish("28442/2026", { kind: "unavailable" });
    expect(await world.collect()).toBe(1);
    expect(await world.stateOf("2026-12-02")).toBe("falhou");
  })
  .and("o Diário da República volta a entregar o PDF do anúncio 28442/2026")(({ world }: World) => {
    world.publish("28442/2026", { kind: "empreitada", anuncio: empreitada("28442/2026") });
  })
  .when("a recolha de 02/12/2026 corre outra vez")(async ({ world }: World) => {
    // state verification
    expect(await world.collect()).toBe(0);
  })
  .then("o Prumod tem o concurso do anúncio 28442/2026")(async ({ world }: World) => {
    expect(await world.concursoWith("28442/2026")).toBeDefined();
    expect(world.source.readCount(idIncmOf("28442/2026"))).toBe(2);
  })
  .and("a recolha de 02/12/2026 fica «correu com concursos»")(async ({ world }: World) => {
    expect(await world.stateOf("2026-12-02")).toBe("correuComConcursos");
  })
  // It needs a database whose schema is behind: the system test binds it.
  .scenario("Uma recolha mais recente do que a base de dados não grava nada")
  .skip()
  .run();
