import type { Access, AccessStatus } from "../../domain/Access.entity.js";
import type { PersonAccessReadModel } from "../../domain/personAccess.readModel.js";

export interface AccessRepository {
  findAccess(userId: string): Promise<Access | undefined>;
  // Inserts the row unless one already exists for the person, or a unique index refuses it (the
  // partial index allows one administrator). Returns nothing; callers read the row back.
  insertAccessIfAbsent(access: Access): Promise<void>;
  hasAdministrator(): Promise<boolean>;
  /** Replaces a row only when every mutable value still matches the caller's read. */
  replaceIfCurrent(current: Access, next: Access): Promise<boolean>;
  /** Changes only status fields when the row still has the status read by the caller. */
  transitionStatus(
    userId: string,
    expectedStatus: AccessStatus,
    nextStatus: AccessStatus,
  ): Promise<boolean>;
  listPeople(): Promise<PersonAccessReadModel[]>;
  installationCompanyId(): Promise<string>;
}
