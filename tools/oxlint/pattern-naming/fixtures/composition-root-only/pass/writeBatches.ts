class NeonWriteBatch {
  constructor(readonly db: string) {}
}

export class NeonWriteBatches {
  constructor(private readonly db: string) {}

  open() {
    return new NeonWriteBatch(this.db);
  }
}
