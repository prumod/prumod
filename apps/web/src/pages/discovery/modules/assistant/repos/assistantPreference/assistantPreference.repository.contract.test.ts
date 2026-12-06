import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../../../tests/support/disposableDatabase.js";
import type { AssistantPreferenceRepository } from "./assistantPreference.repository.js";
import { DrizzleAssistantPreferenceRepository } from "./DrizzleAssistantPreferenceRepository.server.js";
import { InMemoryAssistantPreferenceRepositorySpy } from "./InMemoryAssistantPreferenceRepositorySpy.js";

// Shared contract test for both AssistantPreferenceRepository adapters (design «Seams»): runs
// against InMemoryAssistantPreferenceRepositorySpy and DrizzleAssistantPreferenceRepository as
// cairn_web.

type Fixture = {
  companyA: string;
  companyB: string;
  userA: string;
  userB: string;
  repository: AssistantPreferenceRepository;
  reset(): Promise<void>;
  removeUser(userId: string): Promise<void>;
  close(): Promise<void>;
};

async function inMemory(): Promise<Fixture> {
  const preferences = new InMemoryAssistantPreferenceRepositorySpy();

  const fixture: Fixture = {
    companyA: randomUUID(),
    companyB: randomUUID(),
    userA: "user-ana",
    userB: "user-bruno",
    repository: preferences,
    async reset() {
      fixture.repository = new InMemoryAssistantPreferenceRepositorySpy();
    },
    async removeUser(userId) {
      if (fixture.repository instanceof InMemoryAssistantPreferenceRepositorySpy)
        fixture.repository.removeAccount(userId);
    },
    async close() {},
  };

  return fixture;
}

async function drizzle(): Promise<Fixture> {
  const database = await createDisposableDatabase();
  const companyA = randomUUID();
  const companyB = randomUUID();
  const userA = "user-ana";
  const userB = "user-bruno";

  async function seed() {
    await database.admin.query(
      'TRUNCATE TABLE assistant_preference, company_alvara, company, session, account, verification, user_access, "user" RESTART IDENTITY CASCADE',
    );
    await database.admin.query(
      `INSERT INTO company (id, name, morada, location_label, latitude, longitude, radius_km)
       VALUES ($1, 'Empresa A', 'Rua A', 'Leiria', 39.7436, -8.8071, 50),
              ($2, 'Empresa B', 'Rua B', 'Faro', 37.0194, -7.9304, 40)`,
      [companyA, companyB],
    );
    await database.admin.query(
      `INSERT INTO "user" (id, name, email, "emailVerified")
       VALUES ($1, 'Ana', 'ana@exemplo.test', true), ($2, 'Bruno', 'bruno@exemplo.test', true)`,
      [userA, userB],
    );
  }

  await seed();

  return {
    companyA,
    companyB,
    userA,
    userB,
    repository: new DrizzleAssistantPreferenceRepository(
      createDb({ DATABASE_URL: database.urlAs("cairn_web") }),
    ),
    reset: seed,
    async removeUser(userId) {
      await database.admin.query('DELETE FROM "user" WHERE id = $1', [userId]);
    },
    close: () => database.close(),
  };
}

function contract(name: string, create: () => Promise<Fixture>) {
  describe(`${name} assistant preference repository contract`, () => {
    let fixture: Fixture;
    let created: Promise<Fixture> | undefined;

    beforeEach(async () => {
      created ??= create();
      fixture = await created;
      await fixture.reset();
    });

    afterAll(async () => {
      await (await created)?.close();
    });

    it("gives «Confirmar» to a person who never chose a mode", async () => {
      // result verification
      expect(await fixture.repository.modeOf(fixture.companyA, fixture.userA)).toBe("confirm");
    });

    it("keeps the mode a person chose, and replaces it with a later choice", async () => {
      await fixture.repository.setMode(fixture.companyA, fixture.userA, "off");
      await fixture.repository.setMode(fixture.companyA, fixture.userA, "confirm");
      await fixture.repository.setMode(fixture.companyA, fixture.userA, "off");

      // state verification
      expect(await fixture.repository.modeOf(fixture.companyA, fixture.userA)).toBe("off");
    });

    it("keeps each person's mode apart", async () => {
      await fixture.repository.setMode(fixture.companyA, fixture.userA, "off");

      // state verification
      expect(await fixture.repository.modeOf(fixture.companyA, fixture.userB)).toBe("confirm");
    });

    it("does not give a person's mode to another company", async () => {
      await fixture.repository.setMode(fixture.companyA, fixture.userA, "off");

      // state verification
      expect(await fixture.repository.modeOf(fixture.companyB, fixture.userA)).toBe("confirm");
    });

    it("keeps one choice per person: choosing in another company replaces the earlier one", async () => {
      await fixture.repository.setMode(fixture.companyA, fixture.userA, "off");
      await fixture.repository.setMode(fixture.companyB, fixture.userA, "off");

      // state verification: the table holds one row for the person, now for company B
      expect(await fixture.repository.modeOf(fixture.companyB, fixture.userA)).toBe("off");
      expect(await fixture.repository.modeOf(fixture.companyA, fixture.userA)).toBe("confirm");
    });

    it("forgets the mode when the account goes", async () => {
      await fixture.repository.setMode(fixture.companyA, fixture.userA, "off");
      await fixture.removeUser(fixture.userA);

      // state verification
      expect(await fixture.repository.modeOf(fixture.companyA, fixture.userA)).toBe("confirm");
    });
  });
}

contract("InMemoryAssistantPreferenceRepositorySpy", inMemory);

contract("DrizzleAssistantPreferenceRepository", drizzle);
