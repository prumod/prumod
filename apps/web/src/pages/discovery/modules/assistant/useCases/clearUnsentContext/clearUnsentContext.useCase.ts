import { ok, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";

export class ClearUnsentContextUseCase {
  constructor(private readonly contexts: ContextItemRepository) {}

  async execute(context: ActionContext<Company>): Promise<Result<void>> {
    await this.contexts.clearUnsent(context.company.id, context.actor.userId);

    return ok();
  }
}
