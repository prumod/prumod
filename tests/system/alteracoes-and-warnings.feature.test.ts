// This folder sits outside the workspaces, so it reaches the packages by path.
import { createDb } from "../../packages/db/src/index";
import { PlaceCatalogue } from "../../packages/shared/src/places/places";
import { expect } from "vitest";
import { feature } from "../../features/recolha/alteracoes-and-warnings.feature";
import { idIncmOf } from "../../apps/collector/tests/support/anuncios";
import { realAnuncios, realTextAs } from "../../apps/collector/tests/support/realAnuncios";
import { SystemWorld } from "../../apps/collector/tests/support/systemWorld";
import { LoteTableViewModel } from "../../apps/web/src/pages/discovery/viewModels/loteTable.viewModel";
import {
  ListLotesUseCase,
  defaultSearch,
} from "../../apps/web/src/shared/modules/discovery/discovery";
import {
  DrizzleLoteRepository,
  DrizzleRecolhaRepository,
} from "../../apps/web/src/shared/modules/discovery/discovery.server";
import {
  DrizzleCompanyRepository,
  seedCompany,
} from "../../apps/web/src/shared/modules/company/company.server";

// System test: a controlled Diário da República, the collector's main.ts as cairn_collector (the
// hourly run, then the replay of the «por ler» items), the disposable database, and the web app's
// ListLotesUseCase reading it as cairn_web. The anúncios are real public ones (the pair 15608/2026
// and 17369/2026, and 28450/2026), read from tests/fixtures/diarioDaRepublica under the numbers
// the scenario names. This test lives outside both apps for the reason of
// lotes-within-the-radius.feature.test.ts.

type System = { system: SystemWorld };

/** The numbers and dates of the anúncios as the scenario names them. */
const original = { numero: "1001/2026", publicationDate: "2026-11-25" };

feature
  .beforeEach(async () => ({ system: await SystemWorld.start() }))
  .afterEach(async ({ system }: Partial<System>) => {
    await system?.close();
  })
  .background()
  .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
    async ({ system }: System) => {
      await seedCompany(createDb({ DATABASE_URL: system.database.urlAs() }), {
        name: "Prumod de teste",
        morada: "Rua de teste, 1",
        locationLabel: "Leiria",
        latitude: 39.7436,
        longitude: -8.8071,
      });
    },
  )
  .scenario(
    "A repetição de anúncios por ler lê e junta os anúncios pendentes até não restar nenhum por ler",
  )
  .given(
    "que a recolha de 01/12/2026 guardou o concurso do anúncio 1001/2026 e deixou por ler os anúncios 2002/2026 (alteração a 1001/2026) e 28460/2026 (lote com vários locais)",
  )(async ({ system }: System) => {
    system.diarioDaRepublica.publish(
      "1001/2026",
      realTextAs(realAnuncios.moldeDeMeãs, "1001/2026", idIncmOf("1001/2026")),
    );
    expect(await system.collect()).toBe(0);

    system.diarioDaRepublica.publish(
      "2002/2026",
      realTextAs(realAnuncios.moldeDeMeãsAlterado, "2002/2026", idIncmOf("2002/2026"), {
        ...original,
        idIncm: idIncmOf("1001/2026"),
      }),
    );
    system.diarioDaRepublica.publish(
      "28460/2026",
      realTextAs(realAnuncios.tresLocais, "28460/2026", idIncmOf("28460/2026")),
    );
    await system.leaveUnread("2002/2026", "alteracao", "2026-12-01");
    await system.leaveUnread("28460/2026", "variosLocais", "2026-12-01");
    expect(await system.porLerItems()).toHaveLength(2);
  })
  .when("corre a repetição dos anúncios por ler")(async ({ system }: System) => {
    // state verification
    expect(await system.replay()).toBe(0);
  })
  .then("o concurso do anúncio 1001/2026 fica marcado como «Alterado» com o anúncio 2002/2026")(
    async ({ system }: System) => {
      const concurso = await system.concursoWith("1001/2026");

      expect(concurso?.props.alterado).toBe(true);

      // The controlled feed dates the hourly run 02/12, so the anúncios' own dates do not order
      // them: the chain decides which is current.
      expect(
        Object.fromEntries(
          concurso!.props.anuncios.map((anuncio) => [anuncio.numero, anuncio.isCurrent]),
        ),
      ).toEqual({ "1001/2026": false, "2002/2026": true });
    },
  )
  .and("o Prumod tem o concurso do anúncio 28460/2026 com ⚠ «Vários locais»")(
    async ({ system }: System) => {
      const db = createDb({ DATABASE_URL: system.database.urlAs("cairn_web") });
      const companies = await system.database.admin.query<{ id: string }>("SELECT id FROM company");
      const company = await new DrizzleCompanyRepository(db).get(companies.rows[0]!.id);
      const titulo = (await system.concursoWith("28460/2026"))?.props.titulo;

      const list = (
        await new ListLotesUseCase({
          lotes: new DrizzleLoteRepository(db),
          recolhas: new DrizzleRecolhaRepository(db),
          places: PlaceCatalogue.caop2025(),
        }).execute({ company: company!, now: system.clock.now() }, defaultSearch)
      ).getOrThrow();

      // result verification
      expect(
        LoteTableViewModel.fromDomain(list)
          .groups.filter((group) => group.titulo === titulo)
          .flatMap((group) => group.lotes.map((lote) => [lote.numero, lote.avisos])),
      ).toEqual([[1, ["Vários locais"]]]);
    },
  )
  .and("não resta nenhum anúncio por ler")(async ({ system }: System) => {
    expect(await system.porLerItems()).toEqual([]);
  })
  .run({ includeTags: ["@system"], timeout: 240_000 });
