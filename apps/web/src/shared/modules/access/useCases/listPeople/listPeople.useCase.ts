import type { AccessRepository, PersonAccessReadModel } from "../../access.js";

// Pending people first, then by name. The repository applies the order.
export class ListPeopleUseCase {
  constructor(private readonly dependencies: { repository: AccessRepository }) {}

  execute(): Promise<PersonAccessReadModel[]> {
    return this.dependencies.repository.listPeople();
  }
}
