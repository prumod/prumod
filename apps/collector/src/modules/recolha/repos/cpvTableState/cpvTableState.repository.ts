import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";

export interface CpvTableStateRepository {
  appliedHash(): Promise<string | undefined>;
  recordApplied(hash: string, at: Date, batch: WriteBatch): void;
}
