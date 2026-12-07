import { Spy } from "@prumod/shared/model";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";
import { inMemoryBatch } from "../../infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";
import type { Restorable } from "../../infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";
import type { CpvTableStateRepository } from "./cpvTableState.repository";

export class InMemoryCpvTableStateRepositorySpy
  extends Spy<CpvTableStateRepository>
  implements CpvTableStateRepository, Restorable
{
  private hash: string | undefined;

  async appliedHash() {
    this.record("appliedHash");

    return this.hash;
  }

  recordApplied(hash: string, at: Date, batch: WriteBatch) {
    this.record("recordApplied", hash, at, batch);

    inMemoryBatch(batch).add(this, () => {
      this.hash = hash;
    });
  }

  snapshot() {
    const hash = this.hash;

    return () => {
      this.hash = hash;
    };
  }
}
