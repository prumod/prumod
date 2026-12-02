import { expect } from "vitest";
import { feature } from "../../../../features/recolha/empreitadas-only.feature";
import { expectContentFreeAlert } from "../support/alerts";
import { anuncioText } from "../support/controlledDiarioDaRepublica";
import { SystemWorld } from "../support/systemWorld";

// System test: the collector's main.ts, as the scheduled job runs it, against a controlled
// Diário da República (feed and PDFs over HTTP) and the disposable database, as cairn_collector.
// It binds the @system scenario and the scenario that needs a real migration journal; the
// high-value unit tests (apps/collector/tests/acceptance/) bind every other scenario.

type System = { system: SystemWorld };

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
  .skip()
  .scenario("Repetir a recolha não duplica um concurso")
  .skip()
  .scenario("Um anúncio de outro contrato não se volta a ler")
  .skip()
  .scenario("Um anúncio que a recolha ainda não junta fica por ler, com a sua ligação")
  .skip()
  .scenario("A recolha de uma data fica com o estado da sua última execução")
  .skip()
  .scenario(
    "Uma recolha que não chega ao Diário da República falha, guarda os concursos já recolhidos e avisa sem conteúdo",
  )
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
