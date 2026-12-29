import { randomUUID } from "node:crypto";
import { user } from "@prumod/db/schema/auth";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../../tests/support/disposableDatabase.js";
import { Alvara, Company, CompanyLocation, SearchRadius } from "../../../company/company.js";
import { companyAlvaraTable, companyTable } from "../../../company/company.server.js";
import { Access } from "../../domain/Access.entity.js";
import type { AccessRepository } from "./access.repository.js";
import { DrizzleAccessRepository } from "./DrizzleAccessRepository.server.js";
import { InMemoryAccessRepositorySpy } from "./InMemoryAccessRepositorySpy.js";

type Harness = {
  repository: AccessRepository;
  companyId: string;
  addPerson(person: { userId: string; name: string; email: string }): Promise<void>;
  setCompany(company: Company): Promise<void>;
  close(): Promise<void>;
};

const ana = { userId: "ana", name: "Ana", email: "ana@exemplo.test" };
const bruno = { userId: "bruno", name: "Bruno", email: "bruno@exemplo.test" };
const helena = { userId: "helena", name: "Helena", email: "helena@exemplo.test" };

function companyWith(id: string, morada: string) {
  return new Company(
    id,
    "Prumod de teste",
    morada,
    CompanyLocation.make({ label: "Leiria", latitude: 39.7436, longitude: -8.8071 }),
    SearchRadius.make(50),
    Alvara.make([
      { subcategoria: "1.1", classe: 3 },
      { subcategoria: "1.4", classe: 2 },
    ]),
  );
}

function contract(name: string, createHarness: () => Promise<Harness>) {
  describe(name + " repository contract", () => {
    let harness: Harness;

    beforeEach(async () => {
      harness = await createHarness();
    });

    afterEach(async () => {
      await harness.close();
    });

    it("finds no access for a person who has none", async () => {
      expect(await harness.repository.findAccess("nobody")).toBeUndefined();
    });

    it("keeps the first access row for a person", async () => {
      await harness.addPerson(ana);
      await harness.repository.insertAccessIfAbsent(
        new Access(ana.userId, false, "pending", harness.companyId),
      );
      await harness.repository.insertAccessIfAbsent(
        new Access(ana.userId, false, "approved", harness.companyId),
      );

      expect((await harness.repository.findAccess(ana.userId))?.status).toBe("pending");
    });

    it("refuses a second administrator", async () => {
      await harness.addPerson(helena);
      await harness.addPerson(bruno);
      await harness.repository.insertAccessIfAbsent(
        new Access(helena.userId, true, "approved", harness.companyId),
      );
      await harness.repository.insertAccessIfAbsent(
        new Access(bruno.userId, true, "approved", harness.companyId),
      );

      expect(await harness.repository.hasAdministrator()).toBe(true);
      expect(await harness.repository.findAccess(bruno.userId)).toBeUndefined();
    });

    it("hands the administrator role over to a guest administrator", async () => {
      await harness.addPerson(helena);
      await harness.addPerson(ana);
      await harness.repository.insertAccessIfAbsent(
        new Access(helena.userId, true, "approved", harness.companyId),
      );

      expect(
        await harness.repository.grantGuestAccess(
          new Access(ana.userId, true, "approved", harness.companyId),
        ),
      ).toMatchObject({ userId: ana.userId, administrator: true, status: "approved" });
      expect(await harness.repository.findAccess(helena.userId)).toMatchObject({
        administrator: false,
        status: "approved",
      });
    });

    it("re-approves an existing guest and keeps their company", async () => {
      await harness.addPerson(ana);
      await harness.repository.insertAccessIfAbsent(
        new Access(ana.userId, false, "revoked", harness.companyId),
      );

      expect(
        await harness.repository.grantGuestAccess(
          new Access(ana.userId, false, "approved", randomUUID()),
        ),
      ).toMatchObject({ administrator: false, status: "approved", companyId: harness.companyId });
    });

    it("transitions status only when the observed status is still current", async () => {
      await harness.addPerson(ana);
      await harness.repository.insertAccessIfAbsent(
        new Access(ana.userId, false, "pending", harness.companyId),
      );

      expect(await harness.repository.transitionStatus(ana.userId, "pending", "approved")).toBe(
        true,
      );
      expect(await harness.repository.transitionStatus(ana.userId, "pending", "revoked")).toBe(
        false,
      );

      expect(await harness.repository.findAccess(ana.userId)).toMatchObject({
        administrator: false,
        companyId: harness.companyId,
        status: "approved",
      });
    });

    it("does not transition an unknown person", async () => {
      expect(await harness.repository.transitionStatus("nobody", "pending", "approved")).toBe(
        false,
      );
    });

    it("lists pending people first, then by name", async () => {
      await harness.addPerson(helena);
      await harness.addPerson(bruno);
      await harness.addPerson(ana);
      await harness.repository.insertAccessIfAbsent(
        new Access(helena.userId, true, "approved", harness.companyId),
      );
      await harness.repository.insertAccessIfAbsent(
        new Access(bruno.userId, false, "approved", harness.companyId),
      );
      await harness.repository.insertAccessIfAbsent(
        new Access(ana.userId, false, "pending", harness.companyId),
      );

      const names = (await harness.repository.listPeople()).map((person) => person.name);

      expect(names).toEqual(["Ana", "Bruno", "Helena"]);
    });

    it("finds no access with company for a person who has none", async () => {
      await harness.addPerson(ana);

      expect(await harness.repository.findAccessWithCompany(ana.userId)).toBeUndefined();
    });

    it("finds each person's own access, with the company and its alvará", async () => {
      const company = companyWith(harness.companyId, "Rua de teste, 1");

      await harness.setCompany(company);
      await harness.addPerson(ana);
      await harness.addPerson(bruno);
      await harness.repository.insertAccessIfAbsent(
        new Access(ana.userId, true, "approved", harness.companyId),
      );
      await harness.repository.insertAccessIfAbsent(
        new Access(bruno.userId, false, "pending", harness.companyId),
      );

      const foundAna = await harness.repository.findAccessWithCompany(ana.userId);
      const foundBruno = await harness.repository.findAccessWithCompany(bruno.userId);

      expect(foundAna?.access).toEqual(new Access(ana.userId, true, "approved", harness.companyId));
      expect(foundAna?.company()).toEqual(company);
      expect(foundBruno?.access).toEqual(
        new Access(bruno.userId, false, "pending", harness.companyId),
      );
      expect(foundBruno?.company()).toEqual(company);
    });

    it("sees a revocation and a company change on the next read", async () => {
      await harness.setCompany(companyWith(harness.companyId, "Rua de teste, 1"));
      await harness.addPerson(ana);
      await harness.repository.insertAccessIfAbsent(
        new Access(ana.userId, false, "approved", harness.companyId),
      );
      await harness.repository.findAccessWithCompany(ana.userId);

      const moved = companyWith(harness.companyId, "Rua nova, 2");

      await harness.setCompany(moved);
      await harness.repository.transitionStatus(ana.userId, "approved", "revoked");

      const found = await harness.repository.findAccessWithCompany(ana.userId);

      expect(found?.access.status).toBe("revoked");
      expect(found?.company()).toEqual(moved);
    });

    it("reports the installation's company", async () => {
      expect(await harness.repository.installationCompanyId()).toBe(harness.companyId);
    });
  });
}

contract("In-memory", async () => {
  const companyId = randomUUID();
  const repository = new InMemoryAccessRepositorySpy(companyId);

  return {
    repository,
    companyId,
    addPerson: async (person) => repository.addPerson(person),
    setCompany: async (saved) => repository.addCompany(saved),
    close: async () => {},
  };
});

contract("Drizzle", async () => {
  const disposable = await createDisposableDatabase();

  const [company] = await disposable.db
    .insert(companyTable)
    .values({
      name: "Prumod de teste",
      morada: "Rua de teste, 1",
      locationLabel: "Leiria",
      latitude: 39.7436,
      longitude: -8.8071,
    })
    .returning({ id: companyTable.id });

  return {
    repository: new DrizzleAccessRepository(disposable.db),
    companyId: company!.id,
    addPerson: async (person) => {
      await disposable.db
        .insert(user)
        .values({ id: person.userId, name: person.name, email: person.email, emailVerified: true });
    },
    setCompany: async (saved) => {
      await disposable.db
        .update(companyTable)
        .set({ name: saved.name, morada: saved.morada, radiusKm: saved.radius })
        .where(eq(companyTable.id, saved.id));
      await disposable.db
        .insert(companyAlvaraTable)
        .values(saved.alvara.entries.map((entry) => ({ companyId: saved.id, ...entry })))
        .onConflictDoNothing();
    },
    close: () => disposable.close(),
  };
});
