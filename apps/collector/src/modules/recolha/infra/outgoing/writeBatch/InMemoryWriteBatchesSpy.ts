import { Spy } from "@prumod/shared/model";
import type { WriteBatch, WriteBatches } from "../../../domain/writeBatch.unitOfWork";

export interface Restorable {
  snapshot(): () => void;
}

export interface InMemoryWriteBatch extends WriteBatch {
  add(store: Restorable, write: () => void): void;
}

export class InMemoryWriteBatchSpy extends Spy<InMemoryWriteBatch> implements InMemoryWriteBatch {
  private readonly writes: { store: Restorable; write: () => void }[] = [];
  private committed = false;

  add(store: Restorable, write: () => void) {
    this.record("add", store, write);

    if (this.committed) throw new Error("This batch is already committed.");

    this.writes.push({ store, write });
  }

  async commit() {
    this.record("commit");

    if (this.committed) throw new Error("This batch is already committed.");

    this.committed = true;

    const stores = new Set(this.writes.map((each) => each.store));
    const restores = [...stores].map((store) => store.snapshot());

    try {
      for (const { write } of this.writes) write();
    } catch (error) {
      for (const restore of restores) restore();
      throw error;
    }
  }
}

export class InMemoryWriteBatchesSpy extends Spy<WriteBatches> implements WriteBatches {
  open() {
    this.record("open");

    return new InMemoryWriteBatchSpy();
  }
}

export function inMemoryBatch(batch: WriteBatch): InMemoryWriteBatchSpy {
  if (!(batch instanceof InMemoryWriteBatchSpy))
    throw new Error("An in-memory repository needs an in-memory write batch.");

  return batch;
}
