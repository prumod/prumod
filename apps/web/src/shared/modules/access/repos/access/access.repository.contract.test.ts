import { randomUUID } from "node:crypto";
import { user } from "@prumod/db/schema/auth";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../../tests/support/disposableDatabase.js";
import { companyTable } from "../../../company/company.server.js";
import { Access } from "../../domain/Access.entity.js";
import type { AccessRepository } from "./access.repository.js";
import { DrizzleAccessRepository } from "./DrizzleAccessRepository.server.js";
import { InMemoryAccessRepositorySpy } from "./InMemoryAccessRepositorySpy.js";

// The one kept non-scenario test: both adapters must honour the same behaviour.
type Harness = {
  repository: AccessRepository;
  companyId: string;
  addPerson(person: { userId: string; name: string; email: string }): Promise<void>;
  close(): Promise<void>;
};

const ana = { userId: "ana", name: "Ana", email: "ana@exemplo.test" };
const bruno = { userId: "bruno", name: "Bruno", email: "bruno@exemplo.test" };
const helena = { userId: "helena", name: "Helena", email: "helena@exemplo.test" };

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

    it("replaces a row only when the caller's read is still current", async () => {
      await harness.addPerson(ana);
      await harness.repository.insertAccessIfAbsent(
        new Access(ana.userId, false, "pending", harness.companyId),
      );
      const current = await harness.repository.findAccess(ana.userId);

      expect(
        await harness.repository.replaceIfCurrent(
          current!,
          current!
            .approve(new Access(helena.userId, true, "approved", harness.companyId))
            .getOrThrow(),
        ),
      ).toBe(true);

      expect(
        await harness.repository.replaceIfCurrent(
          current!,
          new Access(ana.userId, false, "revoked", harness.companyId),
        ),
      ).toBe(false);

      expect((await harness.repository.findAccess(ana.userId))?.status).toBe("approved");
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

    it("does not promote a second administrator", async () => {
      await harness.addPerson(helena);
      await harness.addPerson(ana);
      await harness.repository.insertAccessIfAbsent(
        new Access(helena.userId, true, "approved", harness.companyId),
      );
      await harness.repository.insertAccessIfAbsent(
        new Access(ana.userId, false, "approved", harness.companyId),
      );
      const current = await harness.repository.findAccess(ana.userId);

      expect(
        await harness.repository.replaceIfCurrent(
          current!,
          new Access(ana.userId, true, "approved", harness.companyId),
        ),
      ).toBe(false);
      expect((await harness.repository.findAccess(ana.userId))?.administrator).toBe(false);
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
    close: () => disposable.close(),
  };
});
