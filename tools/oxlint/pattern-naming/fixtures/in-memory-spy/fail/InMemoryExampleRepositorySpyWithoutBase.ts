interface ExampleRepository {
  get(): Promise<void>;
}

export class InMemoryExampleRepositorySpy implements ExampleRepository {
  async get() {}
}
