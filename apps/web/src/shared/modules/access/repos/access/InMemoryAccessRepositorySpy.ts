import { Spy } from "@prumod/shared/model";
import { Access, type AccessStatus } from "../../domain/Access.entity.js";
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

  async grantGuestAccess(access: Access) {
    this.record("grantGuestAccess", access);

    if (access.administrator)
      [...this.accesses.values()]
        .filter((other) => other.administrator && other.userId !== access.userId)
        .forEach((other) =>
          this.accesses.set(
            other.userId,
            new Access(other.userId, false, other.status, other.companyId),
          ),
        );

    const existing = this.accesses.get(access.userId);

    const granted = existing
      ? new Access(access.userId, access.administrator, access.status, existing.companyId)
      : access;

    this.accesses.set(access.userId, granted);

    return granted;
  }

  async transitionStatus(userId: string, expectedStatus: AccessStatus, nextStatus: AccessStatus) {
    this.record("transitionStatus", userId, expectedStatus, nextStatus);
    const current = this.accesses.get(userId);

    if (!current || current.status !== expectedStatus) return false;

    this.accesses.set(
      userId,
      new Access(current.userId, current.administrator, nextStatus, current.companyId),
    );

    return true;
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
