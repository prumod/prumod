import { user } from "@prumod/db/schema/auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../tests/support/disposableDatabase.js";
import { companyTable } from "../../../company/company.server.js";
import { Access } from "../../domain/Access.entity.js";
import { DrizzleAccessRepository } from "./DrizzleAccessRepository.server.js";

// Two guest administrators signing in at once. Postgres alone decides this interleaving, so the
// in-memory adapter has no counterpart; the shared behaviour is in the contract test.
describe("DrizzleAccessRepository guest grants under contention", () => {
  let database: DisposableDatabase;
  let repository: DrizzleAccessRepository;
  let companyId: string;

  beforeEach(async () => {
    database = await createDisposableDatabase();
    repository = new DrizzleAccessRepository(database.db);

    const [company] = await database.db
      .insert(companyTable)
      .values({
        name: "Prumod de teste",
        morada: "Rua de teste, 1",
        locationLabel: "Leiria",
        latitude: 39.7436,
        longitude: -8.8071,
      })
      .returning({ id: companyTable.id });

    companyId = company!.id;
    await database.db.insert(user).values(
      ["helena", "ana", "bruno"].map((id) => ({
        id,
        name: id,
        email: id + "@exemplo.test",
        emailVerified: true,
      })),
    );
    await repository.insertAccessIfAbsent(new Access("helena", true, "approved", companyId));
  });

  afterEach(async () => {
    await database.close();
  });

  async function sessionsWaitingOnALock() {
    const result = await database.admin.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
    );

    return result.rows[0]?.n ?? 0;
  }

  it("lets the second guest administrator take the role from the first, leaving one", async () => {
    const holder = await database.admin.connect();

    try {
      // Holding the current administrator's row makes both grants start before either commits.
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM user_access WHERE user_id = 'helena' FOR UPDATE");

      const grants = Promise.allSettled(
        ["ana", "bruno"].map((guest) =>
          repository.grantGuestAccess(new Access(guest, true, "approved", companyId)),
        ),
      );

      await vi.waitFor(async () => expect(await sessionsWaitingOnALock()).toBe(2), {
        timeout: 10_000,
      });
      await holder.query("COMMIT");

      expect((await grants).map((grant) => grant.status)).toEqual(["fulfilled", "fulfilled"]);
    } finally {
      holder.release();
    }

    const administrators = (await repository.listPeople()).filter(
      (person) => person.access.administrator,
    );

    expect(administrators).toHaveLength(1);
  });
});
