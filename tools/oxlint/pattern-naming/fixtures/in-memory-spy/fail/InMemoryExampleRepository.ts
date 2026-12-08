class Spy<T> {
  readonly calls: (keyof T)[] = [];
}

interface ExampleRepository {
  get(): Promise<void>;
}

export class InMemoryExampleRepository extends Spy<ExampleRepository> implements ExampleRepository {
  async get() {}
}
