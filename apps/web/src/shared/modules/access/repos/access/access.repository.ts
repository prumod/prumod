import type { Access, AccessStatus } from "../../domain/Access.entity.js";
import type { PersonAccessReadModel } from "../../domain/personAccess.readModel.js";

export interface AccessRepository {
  findAccess(userId: string): Promise<Access | undefined>;
  insertAccessIfAbsent(access: Access): Promise<void>;
  hasAdministrator(): Promise<boolean>;
  grantGuestAccess(access: Access): Promise<Access>;
  transitionStatus(
    userId: string,
    expectedStatus: AccessStatus,
    nextStatus: AccessStatus,
  ): Promise<boolean>;
  listPeople(): Promise<PersonAccessReadModel[]>;
  installationCompanyId(): Promise<string>;
}
