import { ok, type Result } from "@prumod/shared/model";
import { Access } from "../../domain/Access.entity.js";
import type { AccessRepository } from "../../repos/access/access.repository.js";

export type SignInAsGuestInputDto = { administrator: boolean };

// Gives a guest who just signed in the access they chose, approved: in local development, so a
// developer can try either access level without Google; on a read-only stage, the approved person
// who only reads. At most one administrator exists (a partial
// unique index), so the guest administrator takes the role over; the previous administrator keeps
// their status as an ordinary person.
export class SignInAsGuestUseCase {
  constructor(private readonly dependencies: { repository: AccessRepository }) {}

  async execute(guest: { userId: string }, input: SignInAsGuestInputDto): Promise<Result<Access>> {
    const { repository } = this.dependencies;

    if (input.administrator) {
      const otherAdministrators = (await repository.listPeople())
        .map((person) => person.access)
        .filter((access) => access.administrator && access.userId !== guest.userId);

      await Promise.all(
        otherAdministrators.map((access) =>
          repository.save(new Access(access.userId, false, access.status, access.companyId)),
        ),
      );
    }

    const existing = await repository.findAccess(guest.userId);
    const companyId = existing?.companyId ?? (await repository.installationCompanyId());
    const access = new Access(guest.userId, input.administrator, "approved", companyId);

    if (existing) await repository.save(access);
    else await repository.insertAccessIfAbsent(access);

    const granted = await repository.findAccess(guest.userId);

    if (!granted?.approved || granted.administrator !== input.administrator)
      throw new Error("The guest's access was not granted for " + guest.userId);

    return ok(granted);
  }
}
