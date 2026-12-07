import { ok, type Result } from "@prumod/shared/model";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { AssistantPreferenceRepository } from "../../repos/assistantPreference/assistantPreference.repository.js";
import type { ConversationRepository } from "../../repos/conversation/conversation.repository.js";
import type { ConversationMessageView, ConversationView } from "../../domain/conversation.js";
import { stepViewOf } from "../conversationView.js";

/** Loads the signed-in person's private conversation in their company, with their mode. */
export class GetConversationUseCase {
  constructor(
    private readonly conversations: ConversationRepository,
    private readonly preferences: AssistantPreferenceRepository,
  ) {}

  async execute(context: ActionContext<Company>): Promise<Result<ConversationView>> {
    const [loaded, mode] = await Promise.all([
      this.conversations.history(context.company.id, context.actor.userId),
      this.preferences.modeOf(context.company.id, context.actor.userId),
    ]);

    const messages: ConversationMessageView[] = loaded.messages.map((message) => {
      const latestRun = message.runs.at(-1);

      return {
        id: message.id,
        position: message.position,
        kind: message.kind,
        text: message.text,
        createdAt: message.createdAt.toISOString(),
        reply: latestRun?.reply ?? "",
        outcome: latestRun?.outcome ?? "completed",
        // A confirmation adds a run to its message: the steps of every run, in order.
        steps: message.runs.flatMap((run) => run.steps).map(stepViewOf),
        nextRunPosition: (latestRun?.position ?? 0) + 1,
      };
    });

    return ok({
      messages,
      nextPosition: loaded.nextPosition,
      summarizedThrough: loaded.summarizedThrough,
      mode,
    });
  }
}
