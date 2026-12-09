import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/company/update-the-company-profile.feature";
import {
  profileRefusalStep,
  UpdateCompanyProfileUseCase,
} from "../../../src/shared/modules/company/company.js";
import type { UpdateCompanyProfileInputDto } from "../../../src/shared/modules/company/company.js";
import { createActionCatalogue } from "../../../src/compositionRoot.server.js";
import {
  Alvara,
  Company,
  CompanyLocation,
  SearchRadius,
} from "../../../src/shared/modules/company/company.js";
import type { CompanyRepository } from "../../../src/shared/modules/company/company.js";
import { InMemoryCompanyRepositorySpy } from "../../../src/shared/modules/company/company.js";
import {
  companyAlvaraTable,
  companyTable,
  DrizzleCompanyRepository,
} from "../../../src/shared/modules/company/company.server.js";
import type { ActionContext, Step } from "../../../src/shared/actions/actions.js";
import { createDisposableDatabase } from "../../support/disposableDatabase.js";
import type { DisposableDatabase } from "../../support/disposableDatabase.js";
import { fields } from "../../support/tables.js";

// High-value acceptance tests for UpdateCompanyProfileUseCase and ActionCatalogue registration.
// Every @backend scenario runs on both adapters of CompanyRepository: the in-memory one, and the
// Drizzle one on the disposable database accessed as cairn_web (exercising its grants).

interface CompanyStore {
  reset(companies: readonly Company[]): Promise<void>;
  repository(): CompanyRepository;
  close(): Promise<void>;
}

class MemoryCompanyStore implements CompanyStore {
  private repo = new InMemoryCompanyRepositorySpy();

  async reset(companies: readonly Company[]) {
    this.repo = new InMemoryCompanyRepositorySpy(companies);
  }

  repository() {
    return this.repo;
  }

  async close() {}
}

class DatabaseCompanyStore implements CompanyStore {
  private readonly webRepo: DrizzleCompanyRepository;

  private constructor(private readonly database: DisposableDatabase) {
    this.webRepo = new DrizzleCompanyRepository(
      createDb({ DATABASE_URL: database.urlAs("cairn_web") }),
    );
  }

  static async create() {
    return new DatabaseCompanyStore(await createDisposableDatabase());
  }

  async reset(companies: readonly Company[]) {
    await this.database.admin.query("DELETE FROM company_alvara; DELETE FROM company");

    for (const company of companies) {
      await this.database.db.insert(companyTable).values({
        id: company.id,
        name: company.name,
        morada: company.morada,
        locationLabel: company.location.value,
        latitude: company.location.latitude,
        longitude: company.location.longitude,
        radiusKm: company.radius,
      });

      if (company.alvara.entries.length > 0) {
        await this.database.db.insert(companyAlvaraTable).values(
          company.alvara.entries.map((entry) => ({
            companyId: company.id,
            subcategoria: entry.subcategoria,
            classe: entry.classe,
          })),
        );
      }
    }
  }

  repository() {
    return this.webRepo;
  }

  close() {
    return this.database.close();
  }
}

type World = {
  store: CompanyStore;
  company: Company;
  otherCompany?: Company;
  step?: Step;
  actionKind?: string;
};

function defaultCompany(morada = "Rua de teste, 1", alvara = Alvara.empty()) {
  return new Company(
    randomUUID(),
    "Prumod de teste",
    morada,
    CompanyLocation.make({ label: "Leiria", latitude: 39.7436, longitude: -8.8071 }),
    SearchRadius.make(50),
    alvara,
  );
}

function parseAlvaraRaw(text: string): { subcategoria: string; classe: number }[] {
  if (text.trim() === "") return [];

  return text.split(",").map((part) => {
    const [subcategoria, classe] = part.trim().split(":");

    return { subcategoria: subcategoria?.trim() ?? "", classe: Number(classe?.trim()) };
  });
}

function formatAlvara(company: Company) {
  return company.alvara.entries.map((entry) => `${entry.subcategoria}:${entry.classe}`).join(", ");
}

function contextFor(company: Company): ActionContext<Company> {
  return {
    company,
    actor: { kind: "person", userId: "user-ana" },
    now: new Date("2026-12-02T10:00:00Z"),
  };
}

async function seedWorld(world: World) {
  const all = world.otherCompany ? [world.company, world.otherCompany] : [world.company];

  await world.store.reset(all);
}

async function reloadCompany(world: World) {
  const reloaded = await world.store.repository().get(world.company.id);

  expect(reloaded).toBeDefined();

  return reloaded!;
}

/** Runs the use case and returns the step the call records; a refusal records the assistant's step for it. */
async function run(
  useCase: UpdateCompanyProfileUseCase,
  company: Company,
  input: UpdateCompanyProfileInputDto,
): Promise<Step> {
  const result = await useCase.execute(contextFor(company), input);

  return result.match({
    ok: ({ step }) => step,
    err: (exception) => profileRefusalStep(input, exception),
  });
}

function bind(createStore: () => Promise<CompanyStore>) {
  let store: CompanyStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      async (): Promise<World> => {
        if (store === undefined) throw new Error("The company store was not created.");

        const world: World = { store, company: defaultCompany() };

        await seedWorld(world);

        return world;
      },
    )
    .scenario(
      "Alterar nome, morada, alvará e raio guarda o perfil e regista uma alteração por campo",
    )
    .given("que a empresa tem a morada «Rua de teste, 1» e sem alvará")(async (world: World) => {
      world.company = defaultCompany("Rua de teste, 1", Alvara.empty());
      await seedWorld(world);
    })
    .when("a Ana atualiza o perfil da empresa com:")(async (world: World, { table }) => {
      const map = fields(table);
      const useCase = new UpdateCompanyProfileUseCase(world.store.repository());

      world.step = await run(useCase, world.company, {
        name: map.get("nome"),
        morada: map.get("morada"),
        radiusKm: Number(map.get("raio")),
        alvara: parseAlvaraRaw(map.get("alvará")),
      });
    })
    .then("a empresa passa a ter:")(async (world: World, { table }) => {
      const saved = await reloadCompany(world);
      const map = fields(table);

      // state verification
      expect(saved.name).toBe(map.get("nome"));
      expect(saved.morada).toBe(map.get("morada"));
      expect(saved.location.value).toBe(map.get("localização"));
      expect(saved.radius).toBe(Number(map.get("raio")));
      expect(formatAlvara(saved)).toBe(map.get("alvará"));
    })
    .and("são registadas 4 alterações de dados nos campos «name», «morada», «radiusKm» e «alvara»")(
      (world: World) => {
        // result verification
        expect(world.step?.outcome).toBe("applied");
        expect(world.step?.dataChanges?.map((change) => change.field)).toEqual([
          "name",
          "morada",
          "radiusKm",
          "alvara",
        ]);
      },
    )
    .scenario("Alterar apenas o raio mantém os restantes campos e regista uma única alteração")
    .given("que a empresa tem a morada «Rua de teste, 1» e o alvará «1.1:5»")(
      async (world: World) => {
        world.company = defaultCompany("Rua de teste, 1", Alvara.make(parseAlvaraRaw("1.1:5")));
        await seedWorld(world);
      },
    )
    .when("a Ana atualiza apenas o raio da empresa para 25 km")(async (world: World) => {
      const useCase = new UpdateCompanyProfileUseCase(world.store.repository());
      world.step = await run(useCase, world.company, { radiusKm: 25 });
    })
    .then("a empresa passa a ter:")(async (world: World, { table }) => {
      const saved = await reloadCompany(world);
      const map = fields(table);

      // state verification
      expect(saved.name).toBe(map.get("nome"));
      expect(saved.morada).toBe(map.get("morada"));
      expect(saved.location.value).toBe(map.get("localização"));
      expect(saved.radius).toBe(Number(map.get("raio")));
      expect(formatAlvara(saved)).toBe(map.get("alvará"));
    })
    .and("é registada 1 alteração de dados no campo «radiusKm» de 50 para 25")((world: World) => {
      // result verification
      expect(world.step?.outcome).toBe("applied");
      expect(world.step?.dataChanges).toHaveLength(1);
      expect(world.step?.dataChanges?.[0]?.field).toBe("radiusKm");
      expect(world.step?.dataChanges?.[0]?.oldValue).toBe(50);
      expect(world.step?.dataChanges?.[0]?.newValue).toBe(25);
    })
    .scenario("Um pedido sem alterações é recusado sem gravar")
    .when("a Ana atualiza apenas o raio da empresa para 50 km")(async (world: World) => {
      const useCase = new UpdateCompanyProfileUseCase(world.store.repository());
      world.step = await run(useCase, world.company, { radiusKm: 50 });
    })
    .then("a atualização do perfil é recusada com o motivo «nothingToChange»")((world: World) => {
      // result verification
      expect(world.step?.outcome).toBe("refused");
      expect(world.step?.reason).toBe("nothingToChange");
    })
    .and("não é registada nenhuma alteração de dados")((world: World) => {
      // result verification
      expect(world.step?.dataChanges ?? []).toHaveLength(0);
    })
    .scenario("Um raio fora de 1 a 200 km ou não inteiro é recusado")
    .when("a Ana tenta atualizar o raio da empresa para «<raio>»")(
      async (world: World, { rawExample }) => {
        const useCase = new UpdateCompanyProfileUseCase(world.store.repository());

        world.step = await run(useCase, world.company, {
          radiusKm: Number(rawExample["raio"]),
        });
      },
    )
    .then("a atualização do perfil é recusada com o motivo «invalidInput»")((world: World) => {
      // result verification
      expect(world.step?.outcome).toBe("refused");
      expect(world.step?.reason).toBe("invalidInput");
    })
    .and("o raio da empresa continua a ser 50 km")(async (world: World) => {
      // state verification
      expect((await reloadCompany(world)).radius).toBe(50);
    })
    .scenario("Um nome ou morada vazios são recusados")
    .when("a Ana tenta atualizar o campo «<campo>» da empresa para «   »")(
      async (world: World, { rawExample }) => {
        const useCase = new UpdateCompanyProfileUseCase(world.store.repository());

        const input: UpdateCompanyProfileInputDto =
          rawExample["campo"] === "nome" ? { name: "   " } : { morada: "   " };

        world.step = await run(useCase, world.company, input);
      },
    )
    .then("a atualização do perfil é recusada com o motivo «invalidInput»")((world: World) => {
      // result verification
      expect(world.step?.outcome).toBe("refused");
      expect(world.step?.reason).toBe("invalidInput");
    })
    .and("o nome da empresa continua a ser «Prumod de teste»")(async (world: World) => {
      // state verification
      expect((await reloadCompany(world)).name).toBe("Prumod de teste");
    })
    .scenario("Um alvará inválido é recusado sem alterar o perfil")
    .given("que a empresa tem a morada «Rua de teste, 1» e o alvará «1.1:5»")(
      async (world: World) => {
        world.company = defaultCompany("Rua de teste, 1", Alvara.make(parseAlvaraRaw("1.1:5")));
        await seedWorld(world);
      },
    )
    .when("a Ana tenta atualizar o alvará da empresa para «<alvará>»")(
      async (world: World, { rawExample }) => {
        const useCase = new UpdateCompanyProfileUseCase(world.store.repository());

        world.step = await run(useCase, world.company, {
          alvara: parseAlvaraRaw(rawExample["alvará"]!),
        });
      },
    )
    .then("a atualização do perfil é recusada com o motivo «invalidInput»")((world: World) => {
      // result verification
      expect(world.step?.outcome).toBe("refused");
      expect(world.step?.reason).toBe("invalidInput");
    })
    .and("o alvará da empresa continua a ser «1.1:5»")(async (world: World) => {
      // state verification
      expect(formatAlvara(await reloadCompany(world))).toBe("1.1:5");
    })
    .scenario("Alterar o perfil de uma empresa não altera o de outra empresa")
    .given("que existe outra empresa «Obras do Sul» em Faro com o raio de pesquisa de 40 km")(
      async (world: World) => {
        world.otherCompany = new Company(
          randomUUID(),
          "Obras do Sul",
          "Rua do Sul, 2",
          CompanyLocation.make({ label: "Faro", latitude: 37.0194, longitude: -7.9304 }),
          SearchRadius.make(40),
          Alvara.empty(),
        );
        await seedWorld(world);
      },
    )
    .when("a Ana atualiza apenas o raio da empresa para 20 km")(async (world: World) => {
      const useCase = new UpdateCompanyProfileUseCase(world.store.repository());
      world.step = await run(useCase, world.company, { radiusKm: 20 });
    })
    .then("o raio da empresa continua a ser 20 km")(async (world: World) => {
      // state verification
      expect((await reloadCompany(world)).radius).toBe(20);
    })
    .but("a empresa «Obras do Sul» mantém o raio de pesquisa de 40 km")(async (world: World) => {
      const other = await world.store.repository().get(world.otherCompany!.id);

      // state verification
      expect(other?.radius).toBe(40);
    })
    .scenario(
      "Alterar um campo a partir de uma leitura anterior não desfaz alterações noutros campos",
    )
    .given("que a empresa tem a morada «Rua de teste, 1» e o alvará «1.1:5»")(
      async (world: World) => {
        world.company = defaultCompany("Rua de teste, 1", Alvara.make(parseAlvaraRaw("1.1:5")));
        await seedWorld(world);
      },
    )
    .when("a Ana atualiza o raio da empresa para 80 km e o alvará para «2.1:3»")(
      async (world: World) => {
        const useCase = new UpdateCompanyProfileUseCase(world.store.repository());

        world.step = await run(useCase, world.company, {
          radiusKm: 80,
          alvara: parseAlvaraRaw("2.1:3"),
        });
      },
    )
    .and(
      "o Bruno atualiza apenas o nome da empresa para «Construções Leiria, Lda.» a partir do perfil anterior",
    )(async (world: World) => {
      const useCase = new UpdateCompanyProfileUseCase(world.store.repository());

      const input = { name: "Construções Leiria, Lda." };

      const result = await useCase.execute(
        {
          company: world.company,
          actor: { kind: "person", userId: "user-bruno" },
          now: new Date("2026-12-02T10:01:00Z"),
        },
        input,
      );

      world.step = result.match({
        ok: ({ step }) => step,
        err: (exception) => profileRefusalStep(input, exception),
      });
    })
    .then("a empresa passa a ter:")(async (world: World, { table }) => {
      const saved = await reloadCompany(world);
      const map = fields(table);

      // state verification
      expect(saved.name).toBe(map.get("nome"));
      expect(saved.morada).toBe(map.get("morada"));
      expect(saved.location.value).toBe(map.get("localização"));
      expect(saved.radius).toBe(Number(map.get("raio")));
      expect(formatAlvara(saved)).toBe(map.get("alvará"));
    })
    .scenario("A ação de atualização do perfil está registada no catálogo como ação de dados")
    .when("o catálogo de ações executa «updateCompanyProfile» com o raio 35")(
      async (world: World) => {
        const catalogue = createActionCatalogue(world.store.repository());
        const entry = catalogue.get("updateCompanyProfile");

        world.actionKind = entry?.kind;
        world.step = await catalogue.execute("updateCompanyProfile", contextFor(world.company), {
          radiusKm: 35,
        });
      },
    )
    .then("a ação do catálogo tem o tipo «data» e o resultado «applied»")((world: World) => {
      // result verification
      expect(world.actionKind).toBe("data");
      expect(world.step?.outcome).toBe("applied");
      expect(world.step?.dataChanges).toHaveLength(1);
    })
    .and("o raio da empresa continua a ser 35 km")(async (world: World) => {
      // state verification
      expect((await reloadCompany(world)).radius).toBe(35);
    })
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory CompanyRepository", () => {
  bind(async () => new MemoryCompanyStore());
});

describe("The Drizzle CompanyRepository", () => {
  bind(() => DatabaseCompanyStore.create());
});
