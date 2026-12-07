import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, expect } from "vitest";
import { feature } from "../../../../../features/discovery/company-of-the-installation.feature";
import {
  Alvara,
  Company,
  CompanyLocation,
  SearchRadius,
} from "../../../src/shared/modules/company/company.js";
import {
  DrizzleCompanyRepository,
  companyAlvaraTable,
  companyTable,
  seedCompany,
} from "../../../src/shared/modules/company/company.server.js";
import type { CompanySeed } from "../../../src/shared/modules/company/company.server.js";
import { createDisposableDatabase } from "../../support/disposableDatabase.js";
import type { DisposableDatabase } from "../../support/disposableDatabase.js";
import { fields } from "../../support/tables.js";
import { createTestApplication, testCompany } from "../../support/testSupport.js";
import type { TestApplication } from "../../support/testSupport.js";

// High-value tests of the installation's company: the seed against the disposable database, and the
// readiness check through the compiled Worker's /healthz.

type Database = { database: DisposableDatabase };

type Running = { application: TestApplication };

function seedOf(table: readonly Readonly<Record<string, string>>[]): CompanySeed {
  const given = fields(table);
  const number = (name: string) => Number(given.get(name).replace(",", "."));

  return {
    name: given.get("nome"),
    morada: given.get("morada"),
    locationLabel: given.get("localização"),
    latitude: number("latitude"),
    longitude: number("longitude"),
  };
}

async function onlyCompany(database: DisposableDatabase) {
  const { rows } = await database.admin.query<{ id: string }>("SELECT id FROM company");

  expect(rows).toHaveLength(1);

  return new DrizzleCompanyRepository(database.db).get(rows[0]!.id);
}

feature
  .afterEach(async (context: Partial<Database>) => {
    await context.database?.close();
  })
  .scenario(
    "A instalação cria a empresa a partir da configuração, com o raio por omissão e sem alvará",
  )
  .given("que a instalação não tem empresa")(async () => ({
    database: await createDisposableDatabase(),
  }))
  .and("que a configuração da instalação diz:")(({ database }: Database, { table }) => ({
    seed: seedOf(table),
    database,
  }))
  .when("a instalação cria a empresa")(async ({ database, seed }) => {
    // state verification
    await seedCompany(database.db, seed);
  })
  .then(
    "a instalação tem a empresa «Prumod de teste» em «Leiria» com o raio de pesquisa de 50 km e sem alvará",
  )(async ({ database }) => {
    const company = await onlyCompany(database);

    expect(company?.profile()).toEqual({
      name: "Prumod de teste",
      locationLabel: "Leiria",
      location: { latitude: 39.7436, longitude: -8.8071 },
      radiusKm: 50,
      alvara: { subcategorias: 0, categorias: [] },
    });
    expect([company?.location.latitude, company?.location.longitude]).toEqual([39.7436, -8.8071]);
  })
  .scenario("Criar a empresa outra vez não a duplica nem a altera")
  .given(
    "que a instalação tem a empresa «Prumod de teste» em «Leiria» com o raio de pesquisa de 30 km",
  )(async () => {
    const database = await createDisposableDatabase();
    const id = randomUUID();

    const company = new Company(
      id,
      "Prumod de teste",
      "Rua de teste, 1",
      CompanyLocation.make({ label: "Leiria", latitude: 39.7436, longitude: -8.8071 }),
      SearchRadius.make(30),
      Alvara.make([{ subcategoria: "1.1", classe: 5 }]),
    );

    await database.db.insert(companyTable).values({
      id,
      name: company.name,
      morada: company.morada,
      locationLabel: company.location.value,
      latitude: company.location.latitude,
      longitude: company.location.longitude,
      radiusKm: company.radius,
    });
    await database.db
      .insert(companyAlvaraTable)
      .values({ companyId: id, subcategoria: "1.1", classe: 5 });

    return { database };
  })
  .and("que a configuração da instalação diz:")(({ database }: Database, { table }) => ({
    seed: seedOf(table),
    database,
  }))
  .when("a instalação cria a empresa")(async ({ database, seed }) => {
    // state verification
    await seedCompany(database.db, seed);
  })
  .then("a instalação tem uma só empresa")(async ({ database }) => {
    const { rows } = await database.admin.query("SELECT 1 FROM company");

    // state verification
    expect(rows).toHaveLength(1);
  })
  .and("a empresa é «Prumod de teste» em «Leiria» com o raio de pesquisa de 30 km")(
    async ({ database }) => {
      const company = await onlyCompany(database);

      // state verification
      expect(company?.profile()).toMatchObject({
        name: "Prumod de teste",
        locationLabel: "Leiria",
        radiusKm: 30,
      });
      expect(company?.alvara.entries).toHaveLength(1);
    },
  )
  .scenario("A aplicação só fica pronta quando a instalação tem uma empresa")
  .given("que a instalação <empresa>")(async (_context, { rawExample }) => {
    // One Worker serves both examples: /healthz reads the company on every request.
    application ??= await createTestApplication();

    await application.db.execute(sql`DELETE FROM company`);

    if (rawExample["empresa"] !== "não tem empresa") await seedCompany(application.db, testCompany);

    return { application };
  })
  .when("se verifica se a aplicação está pronta")(async ({ application }: Running) => ({
    health: await application.request("/healthz"),
  }))
  .then("a aplicação <resultado>")(async ({ health }, { rawExample }) => {
    // result verification
    if (rawExample["resultado"] === "está pronta") {
      expect(health.status).toBe(200);
      expect(await health.json()).toMatchObject({ status: "ready" });
    } else {
      expect(health.status).toBe(503);
      expect(await health.json()).toEqual({ status: "notReady", reason: "company" });
    }
  })
  // Creating a database, and starting the compiled Worker, take longer than a unit test's default.
  .run({ timeout: 240_000 });

let application: TestApplication | undefined;

afterAll(async () => {
  await application?.close();
}, 60_000);
