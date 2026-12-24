export interface WriteBatch {
  commit(): Promise<void>;
}

export interface WriteBatches {
  open(): WriteBatch;
}

export class WriteRejected extends Error {
  constructor(readonly sqlState: string) {
    super("The database refused the batch's data: SQLSTATE " + sqlState);
  }
}

export class WriteConflict extends Error {
  constructor(readonly sqlState: string) {
    super("A row with the same key already exists: SQLSTATE " + sqlState);
  }
}
