import { ok, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ConversationRepository } from "../../repos/conversation/conversation.repository.js";

/**
 * «Nova conversa»: the person's conversation is deleted and a fresh one starts. The unsent context
 * stays (rule 19), and so does the daily request count (design «Daily limit per person»).
 */
export class NewConversationUseCase {
  constructor(private readonly conversations: ConversationRepository) {}

  async execute(context: ActionContext<Company>): Promise<Result<void>> {
    await this.conversations.discardConversation(context.company.id, context.actor.userId);

    return ok();
  }
}
