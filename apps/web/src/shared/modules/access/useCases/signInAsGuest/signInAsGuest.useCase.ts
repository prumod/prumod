import { err, Exception, ok, type Result } from "@prumod/shared/model";
import { Access } from "../../domain/Access.entity.js";
import type { AccessRepository } from "../../repos/access/access.repository.js";

export type SignInAsGuestInputDto = { administrator: boolean };

export class GuestAccessChangedConcurrently extends Exception("GuestAccessChangedConcurrently")<{
  message: string;
}> {
  constructor() {
    super({ message: "O acesso de convidado foi alterado entretanto." });
  }
}

type Demotion = { readonly before: Access; readonly after: Access };

// Gives a guest who just signed in the access they chose, approved: in local development, so a
// developer can try either access level without Google; on a read-only stage, the approved person
// who only reads. At most one administrator exists (a partial
// unique index), so the guest administrator takes the role over; the previous administrator keeps
// their status as an ordinary person. Every write is a compare-and-swap on the row this request
// read. If the guest's grant fails, by losing a race or by throwing, the demotion is undone (best
// effort: a restore that itself loses means someone else changed that row or took the role).
export class SignInAsGuestUseCase {
  constructor(private readonly dependencies: { repository: AccessRepository }) {}

  async execute(
    guest: { userId: string },
    input: SignInAsGuestInputDto,
  ): Promise<Result<Access, GuestAccessChangedConcurrently>> {
    const demotion = input.administrator ? await this.demoteAdministrator(guest.userId) : undefined;

    try {
      const granted = await this.grant(guest.userId, input.administrator);

      if (!granted.isOk) await this.restore(demotion);

      return granted;
    } catch (error) {
      await this.restore(demotion);

      throw error;
    }
  }

  // Returns the demotion made, or undefined when there was no other administrator or their row had
  // changed. A lost demotion needs no check here: the one-administrator index then refuses the
  // guest's own promotion, and grant's read-back reports the conflict.
  private async demoteAdministrator(guestId: string): Promise<Demotion | undefined> {
    const { repository } = this.dependencies;

    const before = (await repository.listPeople())
      .map((person) => person.access)
      .find((access) => access.administrator && access.userId !== guestId);

    if (!before) return undefined;

    const after = new Access(before.userId, false, before.status, before.companyId);

    return (await repository.replaceIfCurrent(before, after)) ? { before, after } : undefined;
  }

  private async grant(
    guestId: string,
    administrator: boolean,
  ): Promise<Result<Access, GuestAccessChangedConcurrently>> {
    const { repository } = this.dependencies;
    const existing = await repository.findAccess(guestId);
    const companyId = existing?.companyId ?? (await repository.installationCompanyId());
    const access = new Access(guestId, administrator, "approved", companyId);

    // Either write may lose a race; the read-back below decides the outcome.
    if (existing) await repository.replaceIfCurrent(existing, access);
    else await repository.insertAccessIfAbsent(access);

    const granted = await repository.findAccess(guestId);

    if (!granted?.approved || granted.administrator !== administrator)
      return err(new GuestAccessChangedConcurrently());

    return ok(granted);
  }

  private async restore(demotion: Demotion | undefined) {
    if (demotion)
      await this.dependencies.repository.replaceIfCurrent(demotion.after, demotion.before);
  }
}
