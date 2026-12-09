export interface WriteBatch {
  commit(): Promise<void>;
}

export interface WriteBatches {
  open(): WriteBatch;
}
