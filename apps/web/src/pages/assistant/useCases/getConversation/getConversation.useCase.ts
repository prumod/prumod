import type { Company } from "../../../../server/modules/company/company.js";
import type { ActionContext } from "../../../../shared/actions/actions.js";
import { lisbonDate } from "../../../discovery/discovery.js";
import type { ConversationRepository } from "../conversation.repository.js";
import type { ConversationMessageView, ConversationView } from "../conversation.types.js";

/** Loads the signed-in person's private conversation in their company. */
export class GetConversationUseCase {
  constructor(private readonly conversations: ConversationRepository) {}

  async execute(context: ActionContext<Company>): Promise<ConversationView> {
    const loaded = await this.conversations.load(
      context.company.id,
      context.actor.userId,
      lisbonDate(context.now),
    );

    const messages: ConversationMessageView[] = loaded.messages.map((message) => {
      const latestRun = message.runs[message.runs.length - 1];

      return {
        id: message.id,
        position: message.position,
        kind: message.kind,
        text: message.text,
        createdAt: message.createdAt.toISOString(),
        reply: latestRun?.reply ?? "",
        outcome: latestRun?.outcome ?? "completed",
        steps: (latestRun?.steps ?? []).map((step) => ({
          id: step.id,
          action: step.action,
          kind: step.kind,
          outcome: step.outcome,
          reason: step.reason,
          effect: step.effect,
        })),
      };
    });

    return {
      messages,
      nextPosition: loaded.nextPosition,
      summarizedThrough: loaded.summary?.throughPosition ?? null,
    };
  }
}
