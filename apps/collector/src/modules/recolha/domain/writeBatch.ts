/**
 * Collects the writes of one unit of work and saves them together, or none of them. Repositories
 * queue on it; reads do not see queued writes.
 */
export interface WriteBatch {
  commit(): Promise<void>;
}

/** Opens a new, empty batch. */
export interface WriteBatches {
  open(): WriteBatch;
}
