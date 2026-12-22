import type { Access, AccessStatus } from "../../domain/Access.entity.js";
import type { PersonAccessReadModel } from "../../domain/personAccess.readModel.js";

export interface AccessRepository {
  findAccess(userId: string): Promise<Access | undefined>;
  // Inserts the row unless one already exists for the person, or a unique index refuses it (the
  // partial index allows one administrator). Returns nothing; callers read the row back.
  insertAccessIfAbsent(access: Access): Promise<void>;
  hasAdministrator(): Promise<boolean>;
  /**
   * In one transaction: demotes every other administrator when the guest's access is an
   * administrator's, then inserts the guest's access or updates its status and role (keeping its
   * company). Concurrent calls take turns, so the last guest administrator holds the role.
   */
  grantGuestAccess(access: Access): Promise<Access>;
  /** Changes only status fields when the row still has the status read by the caller. */
  transitionStatus(
    userId: string,
    expectedStatus: AccessStatus,
    nextStatus: AccessStatus,
  ): Promise<boolean>;
  listPeople(): Promise<PersonAccessReadModel[]>;
  installationCompanyId(): Promise<string>;
}
