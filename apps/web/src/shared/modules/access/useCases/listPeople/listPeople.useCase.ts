import { ok, type Result } from "@prumod/shared/model";
import type { PersonAccessReadModel } from "../../domain/personAccess.readModel.js";
import type { AccessRepository } from "../../repos/access/access.repository.js";

// Pending people first, then by name. The repository applies the order.
export class ListPeopleUseCase {
  constructor(private readonly dependencies: { repository: AccessRepository }) {}

  async execute(): Promise<Result<PersonAccessReadModel[]>> {
    return ok(await this.dependencies.repository.listPeople());
  }
}
