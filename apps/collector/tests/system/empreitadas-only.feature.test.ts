import { categorias } from "@prumod/shared/categorias";
import { PlaceCatalogue } from "@prumod/shared/places";
import { expect } from "vitest";
import { feature } from "../../../../features/recolha/empreitadas-only.feature";
import { lisbonWallTime } from "../../src/modules/recolha/recolha";
import { expectContentFreeAlert } from "../support/alerts";
import { cents, fields, isoDate } from "../support/anuncios";
import { anuncioText } from "../support/controlledDiarioDaRepublica";
import { SystemWorld } from "../support/systemWorld";

// System test: the collector's main.ts, as the scheduled job runs it, against a controlled
// Diário da República (feed and PDFs over HTTP) and the disposable database, as cairn_collector.
// It binds the @system scenario and the scenario that needs a real migration journal; the
// high-value unit tests (apps/collector/tests/acceptance/) bind every other scenario.

type System = { system: SystemWorld };

const madail = "Empreitada: Reabilitação e Ampliação da Escola Básica de Madail";
const places = PlaceCatalogue.caop2025();

/** «14/12/2026 17:00», Lisbon time. */
function lisbonInstant(text: string) {
  const [date, time] = text.split(" ");
  const [day, month, year] = (date ?? "").split("/").map(Number);
  const [hour, minute] = (time ?? "").split(":").map(Number);

  return lisbonWallTime(year!, month!, day!, hour!, minute!);
}

function only<T>(items: readonly T[] | undefined): T {
  expect(items).toHaveLength(1);

  return items![0]!;
}

feature
  .beforeEach(async () => ({ system: await SystemWorld.start() }))
  .afterEach(async ({ system }) => {
    await system?.close();
  })
  .scenario("A recolha guarda os concursos de empreitadas e deixa de fora os outros contratos")
  .given("que o Diário da República publicou em 02/12/2026 os anúncios:")(
    ({ system }: System, { table }) => {
      for (const row of table)
        system.diarioDaRepublica.publish(
          row["anúncio"]!,
          anuncioText(row["anúncio"]!, row["tipo de contrato"]!, row["designação do contrato"]!),
        );
    },
  )
  .when("a recolha de 02/12/2026 corre")(async ({ system }: System) => {
    // state verification
    expect(await system.collect()).toBe(0);
  })
  .then(
    "o Prumod tem o concurso «Empreitada: Reabilitação e Ampliação da Escola Básica de Madail»",
  )(async ({ system }: System) => {
    const concurso = await system.concursoWith("28442/2026");

    expect(concurso?.props.titulo).toBe(
      "Empreitada: Reabilitação e Ampliação da Escola Básica de Madail",
    );
    expect(concurso?.props.anuncios[0]?.link).toBe(system.diarioDaRepublica.linkOf("28442/2026"));
    expect(await system.stateOf("2026-12-02")).toBe("correuComConcursos");
  })
  .but("o Prumod não tem os anúncios 28443/2026 e 28450/2026")(async ({ system }: System) => {
    for (const numero of ["28443/2026", "28450/2026"]) {
      expect(await system.concursoWith(numero)).toBeUndefined();
      expect((await system.itemOf(numero))?.status).toBe("outroContrato");
    }
  })
  .scenario("Um concurso recolhido guarda os dados do anúncio e a ligação, sem o PDF")
  .given("que o Diário da República publicou em 02/12/2026 o anúncio de empreitada 28442/2026:")(
    ({ system }: System, { table }) => {
      const given = fields(table);

      // The real anúncio 28442/2026 prints every value of the table; its PDF is built from it.
      expect(given.get("designação do contrato")).toBe(madail);
      system.diarioDaRepublica.publish(
        "28442/2026",
        anuncioText("28442/2026", "Empreitada de Obras Públicas", madail),
      );
    },
  )
  .when("a recolha de 02/12/2026 corre")(async ({ system }: System) => {
    // state verification
    expect(await system.collect()).toBe(0);
  })
  .then(
    "o Prumod tem o concurso «Empreitada: Reabilitação e Ampliação da Escola Básica de Madail»:",
  )(async ({ system }: System, { table }) => {
    const expected = fields(table);
    const concurso = await system.concursoWith("28442/2026");

    expect(concurso?.props.titulo).toBe(madail);
    expect(concurso?.props.entidade.designacao).toBe(expected.get("entidade adjudicante"));
    expect(concurso?.props.publicationDate).toBe(isoDate(expected.get("data de publicação")));
    expect(concurso?.props.deadline).toEqual(lisbonInstant(expected.get("prazo de entrega")));

    return { concurso: concurso! };
  })
  .and("o concurso tem um só lote, o lote 1:")(({ concurso }, { table }) => {
    const expected = fields(table);
    const lote = only(concurso.props.lotes);

    expect(lote.numero).toBe(1);
    expect(places.get(lote.place.placeId ?? "")?.name).toBe(expected.get("folha de local"));
    expect(lote.cpv).toBe(expected.get("CPV"));
    expect(lote.categoriaCpv).toBe(
      categorias.find((categoria) => categoria.name === expected.get("categoria do CPV"))?.id,
    );
    expect(lote.valorCents).toBe(cents(expected.get("valor anunciado")));
    expect(lote.prazoExecucaoDias).toBe(Number.parseInt(expected.get("prazo de execução"), 10));
  })
  .and("o concurso tem o anúncio 28442/2026, com a sua ligação ao Diário da República")(
    ({ system, concurso }) => {
      const anuncio = only(concurso.props.anuncios);

      expect(anuncio.numero).toBe("28442/2026");
      expect(anuncio.link).toBe(system.diarioDaRepublica.linkOf("28442/2026"));
    },
  )
  .but("o Prumod não guarda o PDF do anúncio")(async ({ system, concurso }) => {
    // The collector did download the PDF, and stored the text read from it.
    expect(system.diarioDaRepublica.pdfRequestsOf("28442/2026")).toBe(1);
    expect(concurso.props.texto).toContain("Designação do contrato: " + madail);

    const stored = await system.everythingStored();

    expect(stored.binaryColumns).toEqual([]);
    expect(stored.rows).toContain("28442/2026");
    expect(stored.rows).not.toMatch(/%PDF|endstream|\/Type ?\/Page/);
  })
  .scenario("Repetir a recolha não duplica um concurso")
  .given("que a recolha de 02/12/2026 já guardou o concurso do anúncio de empreitada 28442/2026")(
    async ({ system }: System) => {
      system.diarioDaRepublica.publish(
        "28442/2026",
        anuncioText("28442/2026", "Empreitada de Obras Públicas", madail),
      );
      expect(await system.collect()).toBe(0);
      expect(await system.concursoWith("28442/2026")).toBeDefined();
      expect((await system.feedCursor())?.etag).toMatch(/^"[0-9a-f]{32}"$/);
    },
  )
  .and("o Diário da República continua a publicar o anúncio 28442/2026 em 02/12/2026")(
    ({ system }: System) => {
      // The feed is unchanged: the controlled server answers its ETag with 304.
      expect(system.diarioDaRepublica.feedStatuses).toEqual([200]);
    },
  )
  .when("a recolha de 02/12/2026 corre outra vez")(async ({ system }: System) => {
    // communication verification
    expect(await system.collect()).toBe(0);
    expect(system.diarioDaRepublica.feedStatuses).toEqual([200, 304]);
    expect(system.diarioDaRepublica.pdfRequestsOf("28442/2026")).toBe(1);
  })
  .then("o Prumod tem um só concurso com o anúncio 28442/2026")(async ({ system }: System) => {
    const concurso = await system.concursoWith("28442/2026");
    const stored = await system.everythingStored();

    expect(only(concurso?.props.anuncios).numero).toBe("28442/2026");
    expect(stored.rows.match(/"identificacao":"419928442"/g)).toHaveLength(2);
    expect(await system.stateOf("2026-12-02")).toBe("correuComConcursos");

    return { concurso: concurso! };
  })
  .and("esse concurso tem um só lote")(({ concurso }) => {
    only(concurso.props.lotes);
  })
  .scenario("Um anúncio de outro contrato não se volta a ler")
  .skip()
  .scenario("Um anúncio que a recolha ainda não junta fica por ler, com a sua ligação")
  .skip()
  .scenario(
    "Um anúncio que a recolha não consegue ler ou guardar fica por ler, e a recolha guarda os outros, falha e avisa",
  )
  .skip()
  .scenario(
    "A recolha de uma data continua «falhou» enquanto tiver um anúncio que não conseguiu ler",
  )
  .skip()
  .scenario("A recolha de uma data fica com o estado da sua última execução")
  .skip()
  .scenario(
    "Uma recolha que não chega ao Diário da República falha, guarda os concursos já recolhidos e avisa sem conteúdo",
  )
  .skip()
  .scenario("Uma recolha que falha a meio fica «falhou», mesmo depois de uma execução que correu")
  .skip()
  .scenario(
    "Uma recolha que falha ao ler a lista do Diário da República fica «falhou», mesmo depois de uma execução que correu",
  )
  .skip()
  .scenario(
    "Um anúncio que o Diário da República não entrega por agora fica para a recolha seguinte, e a recolha guarda os outros",
  )
  .skip()
  .scenario("A recolha seguinte lê outra vez o anúncio que o Diário da República não entregou")
  .skip()
  .scenario("Uma recolha mais recente do que a base de dados não grava nada")
  .given("que a base de dados ainda não tem uma migração que a recolha já conhece")(
    ({ system }: System) => {
      system.addMigrationTheDatabaseLacks();
    },
  )
  .and("o Diário da República publicou em 02/12/2026 o anúncio de empreitada 28442/2026")(
    ({ system }: System) => {
      system.diarioDaRepublica.publish(
        "28442/2026",
        anuncioText(
          "28442/2026",
          "Empreitada de Obras Públicas",
          "Empreitada: Reabilitação e Ampliação da Escola Básica de Madail",
        ),
      );
    },
  )
  .when("a recolha de 02/12/2026 corre")(async ({ system }: System) => {
    // state verification
    expect(await system.collect()).toBe(1);
  })
  .then("o Prumod não tem o anúncio 28442/2026")(async ({ system }: System) => {
    expect(await system.concursoWith("28442/2026")).toBeUndefined();
    expect(await system.itemOf("28442/2026")).toBeUndefined();
    expect(system.diarioDaRepublica.pdfRequestsOf("28442/2026")).toBe(0);
  })
  .and("a recolha de 02/12/2026 continua «ainda não correu»")(async ({ system }: System) => {
    expect(await system.stateOf("2026-12-02")).toBe("aindaNaoCorreu");
  })
  .and("é enviado o alerta de recolha falhada, sem o conteúdo de nenhum anúncio")(
    ({ system }: System) => {
      expectContentFreeAlert(system.log);
      expect(system.log.at(-1)).toContain('"schemaBehind"');
    },
  )
  // A step includes the scenario setup: a migrated database and an HTTP server.
  .run({ timeout: 120_000 });
