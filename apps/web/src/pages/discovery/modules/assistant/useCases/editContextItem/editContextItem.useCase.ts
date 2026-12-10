import { err, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import type { InvalidContextText } from "../../domain/exceptions/invalidContextText.exception.js";
import { ContextItemNotFound } from "../../domain/exceptions/contextItemNotFound.exception.js";
import { ContextItemSent } from "../../domain/exceptions/contextItemSent.exception.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";
import type { EditContextItemInputDto } from "./editContextItem.schema.js";

/**
 * Changes the text of one of the person's unsent comments. Its lotes or places and its creation
 * time stay. An item of another person is not found, as if it did not exist. A comment that went
 * with a message is refused: only the unsent ones are the person's to change (decision #200).
 */
export class EditContextItemUseCase {
  constructor(private readonly contexts: ContextItemRepository) {}

  async execute(
    context: ActionContext<Company>,
    input: EditContextItemInputDto,
  ): Promise<Result<ContextItem, ContextItemNotFound | ContextItemSent | InvalidContextText>> {
    const item = await this.contexts.find(context.company.id, context.actor.userId, input.id);

    if (item === undefined) return err(new ContextItemNotFound());

    const edited = item.edit(input.text, context.now);

    if (!edited.isOk) return edited;

    const saved = await this.contexts.save(edited.value);

    return saved.isOk ? edited : err(saved.error);
  }
}
