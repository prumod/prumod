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
 * The database refused a batch for its data: a value it cannot hold or a check it breaks, such as
 * a NUL character or a number out of range. Only SQLSTATEs that the stored data alone causes; the
 * Drizzle adapter keeps the list. Nothing of the batch is stored. The message never quotes the data.
 */
export class WriteRejected extends Error {
  constructor(readonly sqlState: string) {
    super("The database refused the batch's data: SQLSTATE " + sqlState);
  }
}

/**
 * The batch changes a concurso that another run changed since it was read. Nothing of the batch is
 * stored: read the concurso again and apply the change to it.
 */
export class WriteStale extends Error {
  constructor() {
    super("The concurso changed since it was read.");
  }
}

/**
 * The database refused a batch because a row with one of its keys already exists (SQLSTATE 23505):
 * another run stored the same anúncio first, or a defect wrote a key twice. Nothing of the batch is
 * stored. The message never quotes the data.
 */
export class WriteConflict extends Error {
  constructor(readonly sqlState: string) {
    super("A row with the same key already exists: SQLSTATE " + sqlState);
  }
}
