import { ok, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import type { ConversationRepository } from "../../repos/conversation/conversation.repository.js";
import { withRequestClaim } from "../requestClaim.js";

export type NewConversationException = ConversationPositionConflict;

/**
 * «Nova conversa»: the person's conversation is deleted and a fresh one starts. The unsent context
 * stays (rule 19), and so does the daily request count (design «Daily limit per person»). It takes
 * the request claim first: while a send or a confirmation holds the conversation, it is refused.
 */
export class NewConversationUseCase {
  constructor(private readonly conversations: ConversationRepository) {}

  async execute(context: ActionContext<Company>): Promise<Result<void, NewConversationException>> {
    return withRequestClaim(this.conversations, context, async () => {
      await this.conversations.discardConversation(context.company.id, context.actor.userId);

      return ok();
    });
  }
}
