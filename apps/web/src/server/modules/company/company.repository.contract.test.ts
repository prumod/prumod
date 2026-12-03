import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../tests/support/disposableDatabase.js";
import { Alvara, Company, CompanyLocation, Radius } from "./company.js";
import type { CompanyRepository } from "./company.js";
import { InMemoryCompanyRepository } from "./company.repository.fake.js";
import { companyAlvaraTable, companyTable, DrizzleCompanyRepository } from "./company.server.js";

// The kept contract test of the company repository pair: both adapters must behave the same.
type Harness = {
  repository: CompanyRepository;
  add(company: Company): Promise<void>;
  close(): Promise<void>;
};

function aCompany(radiusKm = 50) {
  return new Company(
    randomUUID(),
    "Prumod de teste",
    "Rua de teste, 1",
    CompanyLocation.of("Leiria", 39.7436, -8.8071),
    Radius.of(radiusKm),
    Alvara.of([
      { subcategoria: "2.1", classe: 3 },
      { subcategoria: "1.4", classe: 4 },
      { subcategoria: "1.1", classe: 5 },
    ]),
  );
}

function contract(name: string, createHarness: () => Promise<Harness>) {
  describe(name + " company repository contract", () => {
    let harness: Harness;

    beforeEach(async () => {
      harness = await createHarness();
    });

    afterEach(async () => {
      await harness.close();
    });

    it("has no company, and finds none, before one is added", async () => {
      // result verification
      expect(await harness.repository.exists()).toBe(false);
      expect(await harness.repository.get(randomUUID())).toBeUndefined();
    });

    it("gives back the company with its location, radius and alvará", async () => {
      const company = aCompany(30);

      await harness.add(company);
      const found = await harness.repository.get(company.id);

      // result verification
      expect(await harness.repository.exists()).toBe(true);
      expect(found?.profile()).toEqual({
        name: "Prumod de teste",
        locationLabel: "Leiria",
        radiusKm: 30,
        alvara: { subcategorias: 3, categorias: ["1", "2"] },
      });
      expect(found?.location.latitude).toBe(39.7436);
      expect(found?.alvara.entries.map((entry) => entry.subcategoria)).toEqual([
        "1.1",
        "1.4",
        "2.1",
      ]);
    });

    it("finds no company under another id", async () => {
      await harness.add(aCompany());

      // result verification
      expect(await harness.repository.get(randomUUID())).toBeUndefined();
    });
  });
}

contract("In-memory", async () => {
  const repository = new InMemoryCompanyRepository();

  return {
    repository,
    add: async (company) => {
      repository.add(company);
    },
    close: async () => {},
  };
});

contract("Drizzle", async () => {
  const disposable = await createDisposableDatabase();

  return {
    repository: new DrizzleCompanyRepository(disposable.db),
    add: async (company) => {
      await disposable.db.insert(companyTable).values({
        id: company.id,
        name: company.name,
        morada: company.morada,
        locationLabel: company.location.label,
        latitude: company.location.latitude,
        longitude: company.location.longitude,
        radiusKm: company.radius.km,
      });

      if (company.alvara.entries.length > 0)
        await disposable.db.insert(companyAlvaraTable).values(
          company.alvara.entries.map((entry) => ({
            companyId: company.id,
            subcategoria: entry.subcategoria,
            classe: entry.classe,
          })),
        );
    },
    close: () => disposable.close(),
  };
});
