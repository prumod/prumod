// This folder sits outside the workspaces, so it reaches the packages by path.
import { createDb } from "../../packages/db/src/index";
import { PlaceCatalogue } from "../../packages/shared/src/places/places";
import { expect } from "vitest";
import { feature } from "../../features/discovery/lotes-within-the-radius.feature";
import { anuncioText } from "../../apps/collector/tests/support/controlledDiarioDaRepublica";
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

// System test: a controlled Diário da República, the collector's main.ts as cairn_collector, the
// disposable database, and the web app's ListLotesUseCase reading it as cairn_web. It is the one
// test that crosses the two apps, so it lives outside both (apps/collector and apps/web never
// import each other; scripts/check-boundaries.mjs does not scan this folder).

type System = { system: SystemWorld };

const execucao = "9 - LOCAL DA EXECUÇÃO DO CONTRATO";

/** The real anúncio 28442/2026 with another designação and another section 9 place. */
function anuncioIn(numero: string, designacao: string, local: string) {
  const [distrito, concelho, freguesia] = local.split(", ");
  const text = anuncioText(numero, "Empreitada de Obras Públicas", designacao);
  const at = text.indexOf(execucao);

  if (at < 0) throw new Error("The fixture anúncio has no section 9.");

  const place = text
    .slice(at)
    .replace(/^Distrito: .*$/m, `Distrito: ${distrito}`)
    .replace(/^Concelho: .*$/m, `Concelho: ${concelho}`)
    .replace(/^Freguesia: .*$/m, `Freguesia: ${freguesia}`);

  return text.slice(0, at) + place;
}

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
  .scenario("Os anúncios recolhidos do Diário da República aparecem na tabela dentro do raio")
  .given("que o Diário da República publicou em 02/12/2026 os anúncios de empreitada:")(
    ({ system }: System, { table }) => {
      for (const row of table)
        system.diarioDaRepublica.publish(
          row["anúncio"]!,
          anuncioIn(row["anúncio"]!, row["designação do contrato"]!, row["local de execução"]!),
        );
    },
  )
  .when("a recolha de 02/12/2026 corre")(async ({ system }: System) => {
    // state verification
    expect(await system.collect()).toBe(0);
  })
  .then("a descoberta da Ana lista os lotes:")(async ({ system }: System, { table }) => {
    const db = createDb({ DATABASE_URL: system.database.urlAs("cairn_web") });
    const companies = await system.database.admin.query<{ id: string }>("SELECT id FROM company");

    expect(companies.rows).toHaveLength(1);

    const company = await new DrizzleCompanyRepository(db).get(companies.rows[0]!.id);

    expect(company).toBeDefined();

    const list = (
      await new ListLotesUseCase({
        lotes: new DrizzleLoteRepository(db),
        recolhas: new DrizzleRecolhaRepository(db),
        places: PlaceCatalogue.caop2025(),
      }).execute({ company: company!, now: system.clock.now() }, defaultSearch)
    ).getOrThrow();

    // result verification
    expect(
      LoteTableViewModel.fromDomain(list).groups.flatMap((group) =>
        group.lotes.map((lote) => [group.titulo, String(lote.numero), lote.distancia]),
      ),
    ).toEqual(table.map((row) => [row["concurso"], row["lote"], row["distância"]]));
  })
  .run({ includeTags: ["@system"], timeout: 240_000 });
