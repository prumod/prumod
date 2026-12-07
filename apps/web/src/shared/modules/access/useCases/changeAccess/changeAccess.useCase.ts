import { err, Exception, type Result } from "@prumod/shared/model";
import type { Access, AccessChangeRefusal } from "../../domain/Access.entity.js";
import type { AccessRepository } from "../../repos/access/access.repository.js";

export type AccessAction = "approve" | "revoke";

export class PersonNotFound extends Exception("PersonNotFound")<{ message: string }> {
  constructor() {
    super({ message: "Pessoa não encontrada." });
  }
}

export type ChangeAccessRefusal = PersonNotFound | AccessChangeRefusal;

// Approves or revokes another person's access. The domain refuses self-changes and changes by a
// non-administrator; this use case only loads and saves.
export class ChangeAccessUseCase {
  constructor(
    private readonly dependencies: {
      repository: AccessRepository;
      actor: Access;
    },
  ) {}

  async execute(input: {
    userId: string;
    action: AccessAction;
  }): Promise<Result<Access, ChangeAccessRefusal>> {
    const target = await this.dependencies.repository.findAccess(input.userId);

    if (!target) return err(new PersonNotFound());

    const changed =
      input.action === "approve"
        ? target.approve(this.dependencies.actor)
        : target.revoke(this.dependencies.actor);

    if (!changed.isOk) return changed;

    await this.dependencies.repository.save(changed.value);

    return changed;
  }
}
