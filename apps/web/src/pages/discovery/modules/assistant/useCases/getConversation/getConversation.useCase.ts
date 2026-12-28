import { ok, type Result } from "@prumod/shared/model";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { AssistantPreferenceRepository } from "../../repos/assistantPreference/assistantPreference.repository.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";
import type { ConversationMessageView, ConversationView } from "../../domain/conversation.js";
import type { ContextItemView, SentContextView } from "../../domain/contextView.js";
import type { ConversationRepository } from "../../repos/conversation/conversation.repository.js";
import type { GetContextUseCase } from "../getContext/getContext.useCase.js";
import { stepViewOf } from "../conversationView.js";

export class GetConversationUseCase {
  constructor(
    private readonly dependencies: {
      conversations: ConversationRepository;
      preferences: AssistantPreferenceRepository;
      contexts: ContextItemRepository;
      contextViews: GetContextUseCase;
    },
  ) {}

  async execute(context: ActionContext<Company>): Promise<Result<ConversationView>> {
    const { conversations, preferences, contexts, contextViews } = this.dependencies;

    const [loaded, mode, sent] = await Promise.all([
      conversations.history(context.company.id, context.actor.userId),
      preferences.modeOf(context.company.id, context.actor.userId),
      contexts.sentOf(context.company.id, context.actor.userId),
    ]);

    const views = await contextViews.viewsOf(context, sent);
    const itemsByMessage = new Map<string, ContextItemView[]>();

    for (const [index, item] of sent.entries()) {
      const view = views.at(index);

      if (item.sentWithMessageId === null || view === undefined) continue;

      const list = itemsByMessage.get(item.sentWithMessageId);

      if (list === undefined) {
        itemsByMessage.set(item.sentWithMessageId, [view]);
      } else {
        list.push(view);
      }
    }

    const sentContext: SentContextView[] = loaded.messages.flatMap((message) => {
      const items = itemsByMessage.get(message.id);

      return items === undefined ? [] : [{ messageId: message.id, items }];
    });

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
        steps: message.runs.flatMap((run) => run.steps).map(stepViewOf),
        nextRunPosition: (latestRun?.position ?? 0) + 1,
      };
    });

    return ok({
      messages,
      sent: sentContext,
      nextPosition: loaded.nextPosition,
      summarizedThrough: loaded.summarizedThrough,
      mode,
    });
  }
}
