import { createDb } from "@prumod/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../tests/support/disposableDatabase";
import type { WriteBatches } from "../../domain/writeBatch.unitOfWork";
import { InMemoryWriteBatchesSpy } from "../../infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";
import { NeonWriteBatches } from "../../infra/outgoing/writeBatch/NeonWriteBatches";
import type { CpvTableStateRepository } from "./cpvTableState.repository";
import { DrizzleCpvTableStateRepository } from "./DrizzleCpvTableStateRepository";
import { InMemoryCpvTableStateRepositorySpy } from "./InMemoryCpvTableStateRepositorySpy";

// The shared contract of the CpvTableStateRepository pair: the in-memory adapter must behave as the
// Drizzle one does on the disposable database, connected as cairn_collector.

type Harness = {
  repository: CpvTableStateRepository;
  batches: WriteBatches;
  close(): Promise<void>;
};

async function record(harness: Harness, hash: string) {
  const batch = harness.batches.open();

  harness.repository.recordApplied(hash, new Date("2026-12-03T09:00:00Z"), batch);
  await batch.commit();
}

function contract(name: string, createHarness: () => Promise<Harness>) {
  describe(name + " CPV table state repository contract", () => {
    let harness: Harness;

    beforeEach(async () => {
      harness = await createHarness();
    });

    afterEach(async () => {
      await harness.close();
    });

    it("has no applied hash before the first recompute", async () => {
      expect(await harness.repository.appliedHash()).toBeUndefined();
    });

    it("reads back the hash it recorded", async () => {
      await record(harness, "aaa");

      expect(await harness.repository.appliedHash()).toBe("aaa");
    });

    it("keeps one hash: a later one replaces the earlier", async () => {
      await record(harness, "aaa");
      await record(harness, "bbb");

      expect(await harness.repository.appliedHash()).toBe("bbb");
    });

    it("records nothing before its batch commits", async () => {
      harness.repository.recordApplied("ccc", new Date(), harness.batches.open());

      expect(await harness.repository.appliedHash()).toBeUndefined();
    });
  });
}

contract("In-memory", async () => ({
  repository: new InMemoryCpvTableStateRepositorySpy(),
  batches: new InMemoryWriteBatchesSpy(),
  close: async () => {},
}));

contract("Drizzle", async () => {
  const database = await createDisposableDatabase();
  const db = createDb({ DATABASE_URL: database.urlAs("cairn_collector") });

  return {
    repository: new DrizzleCpvTableStateRepository(db),
    batches: new NeonWriteBatches(db),
    close: () => database.close(),
  };
});
