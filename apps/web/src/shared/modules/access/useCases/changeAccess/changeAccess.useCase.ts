import { err, Exception, ok, type Result } from "@prumod/shared/model";
import type { Access, AccessChangeRefusal } from "../../domain/Access.entity.js";
import type { AccessRepository } from "../../repos/access/access.repository.js";

export type AccessAction = "approve" | "revoke";

export class PersonNotFound extends Exception("PersonNotFound")<{ message: string }> {
  constructor() {
    super({ message: "Pessoa não encontrada." });
  }
}

export class AccessChangedConcurrently extends Exception("AccessChangedConcurrently")<{
  message: string;
}> {
  constructor() {
    super({ message: "O acesso foi alterado entretanto." });
  }
}

export type ChangeAccessRefusal = PersonNotFound | AccessChangedConcurrently | AccessChangeRefusal;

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

    if (
      !(await this.dependencies.repository.transitionStatus(
        target.userId,
        target.status,
        changed.value.status,
      ))
    ) {
      const current = await this.dependencies.repository.findAccess(target.userId);

      if (current?.status === changed.value.status) return ok(current);

      return err(new AccessChangedConcurrently());
    }

    return changed;
  }
}
