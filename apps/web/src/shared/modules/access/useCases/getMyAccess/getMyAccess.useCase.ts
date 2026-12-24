import { ok, type Result } from "@prumod/shared/model";
import { Access } from "../../domain/Access.entity.js";
import type { SignedInPerson } from "../../domain/SignedInPerson.js";
import type { AccessRepository } from "../../repos/access/access.repository.js";

export class GetMyAccessUseCase {
  constructor(
    private readonly dependencies: {
      repository: AccessRepository;
      bootstrapEmail: string | undefined;
      readOnly: boolean;
    },
  ) {}

  async execute(person: SignedInPerson): Promise<Result<Access>> {
    const { repository, bootstrapEmail, readOnly } = this.dependencies;
    const existing = await repository.findAccess(person.id);

    if (existing) return ok(existing);

    const companyId = await repository.installationCompanyId();

    if (readOnly) return ok(new Access(person.id, false, "pending", companyId));
    const matchesBootstrap = person.emailVerified && person.email.toLowerCase() === bootstrapEmail;
    const administrator = matchesBootstrap && !(await repository.hasAdministrator());

    await repository.insertAccessIfAbsent(
      new Access(person.id, administrator, administrator ? "approved" : "pending", companyId),
    );

    const created = await repository.findAccess(person.id);

    if (created) return ok(created);

    await repository.insertAccessIfAbsent(new Access(person.id, false, "pending", companyId));

    const joined = await repository.findAccess(person.id);

    if (!joined) throw new Error("Access row was not created for " + person.id);

    return ok(joined);
  }
}
