import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../../tests/support/disposableDatabase.js";
import { Alvara, Company, CompanyLocation, SearchRadius } from "../../company.js";
import type { CompanyRepository } from "../../company.js";
import { InMemoryCompanyRepositorySpy } from "../../company.js";
import {
  companyAlvaraTable,
  companyTable,
  DrizzleCompanyRepository,
} from "../../company.server.js";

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
    CompanyLocation.make({ label: "Leiria", latitude: 39.7436, longitude: -8.8071 }),
    SearchRadius.make(radiusKm),
    Alvara.make([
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
        location: { latitude: 39.7436, longitude: found?.location.longitude },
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

    it("saves name, morada, radius and alvará without moving the location or touching another company", async () => {
      const company = aCompany(50);

      const other = new Company(
        randomUUID(),
        "Outra empresa",
        "Rua do Sul, 9",
        CompanyLocation.make({ label: "Faro", latitude: 37.0194, longitude: -7.9304 }),
        SearchRadius.make(40),
        Alvara.make([{ subcategoria: "1.1", classe: 2 }]),
      );

      await harness.add(company);
      await harness.add(other);

      const updated = company.updateProfile({
        name: "Construções Leiria, Lda.",
        morada: "Av. Marquês de Pombal, 12",
        radius: SearchRadius.make(25),
        alvara: Alvara.make([{ subcategoria: "5.1", classe: 4 }]),
      });

      await harness.repository.save(updated.getOrThrow());

      const reloaded = await harness.repository.get(company.id);
      const reloadedOther = await harness.repository.get(other.id);

      // state verification
      expect(reloaded?.name).toBe("Construções Leiria, Lda.");
      expect(reloaded?.morada).toBe("Av. Marquês de Pombal, 12");
      expect(reloaded?.radius).toBe(25);
      expect(reloaded?.location.equal(company.location)).toBe(true);
      expect(reloaded?.alvara.entries).toEqual([{ subcategoria: "5.1", classe: 4 }]);
      expect(reloadedOther?.name).toBe("Outra empresa");
      expect(reloadedOther?.radius).toBe(40);
      expect(reloadedOther?.alvara.entries).toEqual([{ subcategoria: "1.1", classe: 2 }]);
    });

    it("clears the alvará when saved empty", async () => {
      const company = aCompany(50);

      await harness.add(company);

      const cleared = company.updateProfile({ alvara: Alvara.empty() });

      await harness.repository.save(cleared.getOrThrow());

      const reloaded = await harness.repository.get(company.id);

      // state verification
      expect(reloaded?.alvara.entries).toEqual([]);
    });

    it("preserves concurrent edits to radius and alvará when a stale snapshot saves a name change", async () => {
      const company = aCompany(50);

      await harness.add(company);

      const firstSnapshot = await harness.repository.get(company.id);
      const staleSnapshot = await harness.repository.get(company.id);

      expect(firstSnapshot).toBeDefined();
      expect(staleSnapshot).toBeDefined();

      const radiusAndAlvaraSaved = firstSnapshot!.updateProfile({
        radius: SearchRadius.make(80),
        alvara: Alvara.make([{ subcategoria: "5.1", classe: 4 }]),
      });

      await harness.repository.save(radiusAndAlvaraSaved.getOrThrow());

      const nameSavedFromStale = staleSnapshot!.updateProfile({
        name: "Construções Leiria, Lda.",
      });

      await harness.repository.save(nameSavedFromStale.getOrThrow());

      const reloaded = await harness.repository.get(company.id);

      // state verification
      expect(reloaded?.name).toBe("Construções Leiria, Lda.");
      expect(reloaded?.morada).toBe(company.morada);
      expect(reloaded?.radius).toBe(80);
      expect(reloaded?.alvara.entries).toEqual([{ subcategoria: "5.1", classe: 4 }]);
    });

    it("preserves concurrent edits to name, morada and radius when a stale snapshot saves an alvará change", async () => {
      const company = aCompany(50);

      await harness.add(company);

      const firstSnapshot = await harness.repository.get(company.id);
      const staleSnapshot = await harness.repository.get(company.id);

      expect(firstSnapshot).toBeDefined();
      expect(staleSnapshot).toBeDefined();

      const fieldsSaved = firstSnapshot!.updateProfile({
        name: "Construções Leiria, Lda.",
        morada: "Av. Marquês de Pombal, 12",
        radius: SearchRadius.make(80),
      });

      await harness.repository.save(fieldsSaved.getOrThrow());

      const alvaraSavedFromStale = staleSnapshot!.updateProfile({
        alvara: Alvara.make([{ subcategoria: "5.1", classe: 4 }]),
      });

      await harness.repository.save(alvaraSavedFromStale.getOrThrow());

      const reloaded = await harness.repository.get(company.id);

      // state verification
      expect(reloaded?.name).toBe("Construções Leiria, Lda.");
      expect(reloaded?.morada).toBe("Av. Marquês de Pombal, 12");
      expect(reloaded?.radius).toBe(80);
      expect(reloaded?.alvara.entries).toEqual([{ subcategoria: "5.1", classe: 4 }]);
    });

    it("keeps both edits when two stale snapshots change different subcategorias of the alvará", async () => {
      const company = aCompany();

      await harness.add(company);

      const adding = company.updateProfile({
        alvara: Alvara.make([...company.alvara.entries, { subcategoria: "5.1", classe: 4 }]),
      });

      const removing = company.updateProfile({
        alvara: Alvara.make([
          { subcategoria: "1.4", classe: 4 },
          { subcategoria: "2.1", classe: 9 },
        ]),
      });

      await harness.repository.save(adding.getOrThrow());
      await harness.repository.save(removing.getOrThrow());

      // state verification
      expect((await harness.repository.get(company.id))?.alvara.entries).toEqual([
        { subcategoria: "1.4", classe: 4 },
        { subcategoria: "2.1", classe: 9 },
        { subcategoria: "5.1", classe: 4 },
      ]);
    });
  });
}

contract("In-memory", async () => {
  const repository = new InMemoryCompanyRepositorySpy();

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
        locationLabel: company.location.value,
        latitude: company.location.latitude,
        longitude: company.location.longitude,
        radiusKm: company.radius,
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
