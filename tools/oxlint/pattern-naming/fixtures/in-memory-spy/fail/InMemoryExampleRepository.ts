interface ExampleRepository {
  get(): Promise<void>;
}

export class InMemoryExampleRepository implements ExampleRepository {
  async get() {}
}
