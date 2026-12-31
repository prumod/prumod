import fc from "fast-check";
import { afterAll, beforeAll, describe, it } from "vitest";
import { DatabaseAssistantStore } from "../support/databaseAssistantStore.js";
import {
  assertApplyingRecovery,
  assertClaimConfirmApplyLifecycle,
  lifecycleOpsArbitrary,
  recoveryScenarioArbitrary,
} from "./claimConfirmApply.js";

describe("claim, confirm, apply lifecycle (PostgreSQL)", () => {
  let store: DatabaseAssistantStore;

  beforeAll(async () => {
    store = await DatabaseAssistantStore.create();
  });

  afterAll(async () => {
    await store.close();
  });

  it("enforces claim, confirmation, and apply invariants against PostgreSQL", async () => {
    await fc.assert(
      fc.asyncProperty(lifecycleOpsArbitrary(8), async (ops) => {
        await assertClaimConfirmApplyLifecycle(store, ops);
      }),
      { numRuns: 6 },
    );
  });

  it("settles an interrupted applying step consistently against PostgreSQL", async () => {
    await fc.assert(
      fc.asyncProperty(recoveryScenarioArbitrary, async (scenario) => {
        await assertApplyingRecovery(store, scenario);
      }),
      { numRuns: 6 },
    );
  });
});
