export interface WriteBatch {
  commit(): Promise<void>;
}

export interface OrderUnitOfWork {
  commit(): Promise<void>;
}
