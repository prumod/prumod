import { Spy } from "@prumod/shared/model";
import { Access } from "../../domain/Access.entity.js";
import type { PersonAccessReadModel } from "../../domain/personAccess.readModel.js";
import type { AccessRepository } from "./access.repository.js";

type FakePerson = { userId: string; name: string; email: string };

// In-memory adapter for the same contract as DrizzleAccessRepository (access.repository.contract.test.ts).
export class InMemoryAccessRepositorySpy extends Spy<AccessRepository> implements AccessRepository {
  private readonly accesses = new Map<string, Access>();
  private readonly people = new Map<string, FakePerson>();

  constructor(private readonly companyId: string) {
    super();
  }

  addPerson(person: FakePerson) {
    this.people.set(person.userId, person);
  }

  async findAccess(userId: string) {
    this.record("findAccess", userId);

    return this.accesses.get(userId);
  }

  async insertAccessIfAbsent(access: Access) {
    this.record("insertAccessIfAbsent", access);

    if (this.accesses.has(access.userId)) return;

    if (access.administrator && (await this.hasAdministrator())) return;

    this.accesses.set(access.userId, access);
  }

  async hasAdministrator() {
    this.record("hasAdministrator");

    return [...this.accesses.values()].some((access) => access.administrator);
  }

  async save(access: Access) {
    this.record("save", access);

    this.accesses.set(access.userId, access);
  }

  // Same order as DrizzleAccessRepository.listPeople: pending first, then by name.
  async listPeople(): Promise<PersonAccessReadModel[]> {
    this.record("listPeople");

    return [...this.people.values()]
      .flatMap((person) => {
        const access = this.accesses.get(person.userId);

        return access ? [{ ...person, access }] : [];
      })
      .sort(
        (left, right) =>
          Number(right.access.status === "pending") - Number(left.access.status === "pending") ||
          left.name.localeCompare(right.name),
      );
  }

  async installationCompanyId() {
    this.record("installationCompanyId");

    return this.companyId;
  }
}
