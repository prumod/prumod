import { ok, type Result } from "@prumod/shared/model";
import { Access } from "../../domain/Access.entity.js";
import type { AccessRepository } from "../../repos/access/access.repository.js";

export type SignInAsGuestInputDto = { administrator: boolean };

// Gives a guest who just signed in the access they chose, approved: in local development, so a
// developer can try either access level without Google; on a read-only stage, the approved person
// who only reads. At most one administrator exists (a partial unique index), so the guest
// administrator takes the role over; the previous administrator keeps their status as an ordinary
// person. The repository makes the handover in one transaction, so it happens whole or not at all.
export class SignInAsGuestUseCase {
  constructor(private readonly dependencies: { repository: AccessRepository }) {}

  async execute(guest: { userId: string }, input: SignInAsGuestInputDto): Promise<Result<Access>> {
    const { repository } = this.dependencies;
    const companyId = await repository.installationCompanyId();

    return ok(
      await repository.grantGuestAccess(
        new Access(guest.userId, input.administrator, "approved", companyId),
      ),
    );
  }
}
