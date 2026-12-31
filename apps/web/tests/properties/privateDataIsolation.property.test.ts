import fc from "fast-check";
import { describe, it } from "vitest";
import { MemoryAssistantStore } from "../support/assistantWorld.js";
import { assertPrivateDataIsolation, scheduleArbitrary } from "./privateDataIsolation.js";

describe("private data isolation (in-memory)", () => {
  it("keeps Person B's observations identical whether or not Person A has activity, and blocks cross-user reads and writes", async () => {
    const store = new MemoryAssistantStore();

    await fc.assert(
      fc.asyncProperty(scheduleArbitrary(14), async (schedule) => {
        await assertPrivateDataIsolation(store, schedule);
      }),
      { numRuns: 50 },
    );
  });
});
