import fc from "fast-check";
import { afterAll, beforeAll, describe, it } from "vitest";
import { DatabaseAssistantStore } from "../support/databaseAssistantStore.js";
import { assertPrivateDataIsolation, scheduleArbitrary } from "./privateDataIsolation.js";

describe("private data isolation (PostgreSQL)", () => {
  let store: DatabaseAssistantStore;

  beforeAll(async () => {
    store = await DatabaseAssistantStore.create();
  });

  afterAll(async () => {
    await store.close();
  });

  it("keeps Person B's observations identical whether or not Person A has activity against PostgreSQL", async () => {
    await fc.assert(
      fc.asyncProperty(scheduleArbitrary(8), async (schedule) => {
        await assertPrivateDataIsolation(store, schedule);
      }),
      { numRuns: 6 },
    );
  });
});
