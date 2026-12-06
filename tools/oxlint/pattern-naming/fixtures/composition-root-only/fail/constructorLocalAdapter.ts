class NeonWriteBatch {}

export class NeonWriteBatches {
  readonly batch: NeonWriteBatch;

  constructor() {
    this.batch = new NeonWriteBatch();
  }
}
