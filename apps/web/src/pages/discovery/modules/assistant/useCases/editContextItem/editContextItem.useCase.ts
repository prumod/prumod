import { err, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ContextItem, InvalidContextText } from "../../domain/ContextItem.entity.js";
import { ContextItemNotFound } from "../../domain/exceptions/contextItemNotFound.exception.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";
import type { EditContextItemInputDto } from "./editContextItem.schema.js";

/**
 * Changes the text of one of the person's unsent comments. Its lotes or places and its creation
 * time stay. An item of another person is not found, as if it did not exist. Only the person edits.
 */
export class EditContextItemUseCase {
  constructor(private readonly contexts: ContextItemRepository) {}

  async execute(
    context: ActionContext<Company>,
    input: EditContextItemInputDto,
  ): Promise<Result<ContextItem, ContextItemNotFound | InvalidContextText>> {
    const item = await this.contexts.find(context.company.id, context.actor.userId, input.id);

    if (item === undefined) return err(new ContextItemNotFound());

    const edited = item.edit(input.text, context.now);

    if (edited.isOk) await this.contexts.save(edited.value);

    return edited;
  }
}
