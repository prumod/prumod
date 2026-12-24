import { describe, expect, it } from "vitest";
import { InMemoryWriteBatchesSpy, inMemoryBatch } from "./InMemoryWriteBatchesSpy";

const store = { snapshot: () => () => {} };

describe("InMemoryWriteBatchSpy", () => {
  it("records each queued write with the store it went to, in order, and the commit", async () => {
    const batch = inMemoryBatch(new InMemoryWriteBatchesSpy().open());
    const first = () => {};
    const second = () => {};

    batch.add(store, first);
    batch.add(store, second);
    await batch.commit();

    expect(batch.calls.map((call) => call.method)).toEqual(["add", "add", "commit"]);
    expect(batch.callsTo("add")).toEqual([
      [store, first],
      [store, second],
    ]);
  });
});
