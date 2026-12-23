import { err, ok, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import { ContextItemNotFound } from "../../domain/exceptions/contextItemNotFound.exception.js";
import { ContextItemSent } from "../../domain/exceptions/contextItemSent.exception.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";
import type { DeleteContextItemInputDto } from "./deleteContextItem.schema.js";

export class DeleteContextItemUseCase {
  constructor(private readonly contexts: ContextItemRepository) {}

  async execute(
    context: ActionContext<Company>,
    input: DeleteContextItemInputDto,
  ): Promise<Result<void, ContextItemNotFound | ContextItemSent>> {
    const item = await this.contexts.find(context.company.id, context.actor.userId, input.id);

    if (item === undefined) return err(new ContextItemNotFound());

    const removed = await this.contexts.remove(context.company.id, context.actor.userId, input.id);

    return removed.isOk ? ok(undefined) : err(removed.error);
  }
}
