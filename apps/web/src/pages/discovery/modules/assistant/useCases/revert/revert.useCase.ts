import { err, ok, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import type { ConversationRepository } from "../../repos/conversation/conversation.repository.js";
import { withRequestClaim } from "../requestClaim.js";

export type RevertException = ConversationPositionConflict;

/** What the page gets back: the text of the reverted message, for the request field. */
export type RevertOutputDto = { readonly text: string };

/**
 * Reverter (story 46): the person edits a message they sent and sends it again. The message at
 * `position` and every message after it are deleted with their replies, and the items that went
 * with them return to unsent or are deleted (see `ConversationRepository.discardFrom`). The
 * message's text goes back to the request field. It names a message of the person's own
 * conversation only, so a forged position finds nothing of another person's. It takes the
 * request claim first: while a send or a confirmation holds the conversation, it is refused.
 */
export class RevertUseCase {
  constructor(private readonly conversations: ConversationRepository) {}

  async execute(
    context: ActionContext<Company>,
    input: { readonly position: number },
  ): Promise<Result<RevertOutputDto, RevertException>> {
    return withRequestClaim(this.conversations, context, () => this.revert(context, input));
  }

  private async revert(
    context: ActionContext<Company>,
    input: { readonly position: number },
  ): Promise<Result<RevertOutputDto, RevertException>> {
    const { messages } = await this.conversations.history(context.company.id, context.actor.userId);
    const message = messages.find((each) => each.position === input.position);

    // The page shows a conversation that has changed meanwhile: it reads it again.
    if (message === undefined) return err(new ConversationPositionConflict());

    await this.conversations.discardFrom(context.company.id, context.actor.userId, input.position);

    // A comment message keeps its text in the comment, so the request field stays empty.
    return ok({ text: message.kind === "request" ? message.text : "" });
  }
}
