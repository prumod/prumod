import { ok, type Result } from "@prumod/shared/model";
import { Access } from "../../domain/Access.entity.js";
import type { AccessRepository } from "../../repos/access/access.repository.js";

export type SignInAsGuestInputDto = { administrator: boolean };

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
