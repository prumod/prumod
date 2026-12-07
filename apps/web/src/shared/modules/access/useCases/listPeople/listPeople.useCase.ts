import { ok, type Result } from "@prumod/shared/model";
import type { AccessRepository, PersonAccessReadModel } from "../../access.js";

// Pending people first, then by name. The repository applies the order.
export class ListPeopleUseCase {
  constructor(private readonly dependencies: { repository: AccessRepository }) {}

  async execute(): Promise<Result<PersonAccessReadModel[]>> {
    return ok(await this.dependencies.repository.listPeople());
  }
}
