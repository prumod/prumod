import { Entity, err, Exception, ok, type Result } from "@prumod/shared/model";
import { AdministratorRequired } from "./exceptions/administratorRequired.exception.js";

export const accessStatuses = ["pending", "approved", "revoked"] as const;

export type AccessStatus = (typeof accessStatuses)[number];

export class CannotChangeOwnAccess extends Exception("CannotChangeOwnAccess")<{
  message: string;
}> {
  constructor() {
    super({ message: "Não pode alterar o seu acesso." });
  }
}

export type AccessChangeRefusal = CannotChangeOwnAccess | AdministratorRequired;

export class Access extends Entity {
  constructor(
    readonly userId: string,
    readonly administrator: boolean,
    readonly status: AccessStatus,
    readonly companyId: string,
  ) {
    super(userId);
  }

  get approved() {
    return this.status === "approved";
  }

  approve(by: Access): Result<Access, AccessChangeRefusal> {
    return this.changeStatus("approved", by);
  }

  revoke(by: Access): Result<Access, AccessChangeRefusal> {
    return this.changeStatus("revoked", by);
  }

  private changeStatus(status: AccessStatus, by: Access): Result<Access, AccessChangeRefusal> {
    if (by.equals(this)) return err(new CannotChangeOwnAccess());

    if (!by.administrator || !by.approved) return err(new AdministratorRequired());

    return ok(new Access(this.userId, this.administrator, status, this.companyId));
  }
}
