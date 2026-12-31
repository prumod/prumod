import fc from "fast-check";
import { describe, it } from "vitest";
import { MemoryAssistantStore } from "../support/assistantWorld.js";
import {
  assertApplyingRecovery,
  assertClaimConfirmApplyLifecycle,
  lifecycleOpsArbitrary,
  recoveryScenarioArbitrary,
} from "./claimConfirmApply.js";

describe("claim, confirm, apply lifecycle (in-memory)", () => {
  it("applies a change at most once, only after its owner confirms it, only as proposed, not while off, and never stores stale confirmations or leaves claim/outcome inconsistent", async () => {
    const store = new MemoryAssistantStore();

    await fc.assert(
      fc.asyncProperty(lifecycleOpsArbitrary(14), async (ops) => {
        await assertClaimConfirmApplyLifecycle(store, ops);
      }),
      { numRuns: 50 },
    );
  });

  it("settles an interrupted applying step without double-applying, overwriting concurrent edits, or writing when changes are off", async () => {
    const store = new MemoryAssistantStore();

    await fc.assert(
      fc.asyncProperty(recoveryScenarioArbitrary, async (scenario) => {
        await assertApplyingRecovery(store, scenario);
      }),
      { numRuns: 30 },
    );
  });
});
