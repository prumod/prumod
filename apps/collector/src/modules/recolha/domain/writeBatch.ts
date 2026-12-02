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

/**
 * The database refused a batch for its data: a value it cannot hold or a constraint it breaks
 * (SQLSTATE class 22 or 23). Nothing of the batch is stored. The message never quotes the data.
 */
export class WriteRejected extends Error {
  constructor(readonly sqlState: string) {
    super("The database refused the batch's data: SQLSTATE " + sqlState);
  }
}
