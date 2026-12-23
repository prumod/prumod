import { err, ok, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import type { ConversationRepository } from "../../repos/conversation/conversation.repository.js";
import { withRequestClaim } from "../requestClaim.js";

export type RevertException = ConversationPositionConflict;

export type RevertOutputDto = { readonly text: string };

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

    if (message === undefined) return err(new ConversationPositionConflict());

    await this.conversations.discardFrom(context.company.id, context.actor.userId, input.position);

    return ok({ text: message.kind === "request" ? message.text : "" });
  }
}
