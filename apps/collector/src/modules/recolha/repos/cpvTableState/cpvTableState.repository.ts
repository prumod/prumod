import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";

/** The CPV table the stored `categoria_cpv` values come from: its hash, and when it was applied. */
export interface CpvTableStateRepository {
  /** The hash of the table the lotes' categorias were last computed from; undefined before the first. */
  appliedHash(): Promise<string | undefined>;
  /** Queues the hash of the table whose categorias the same batch writes. */
  recordApplied(hash: string, at: Date, batch: WriteBatch): void;
}
