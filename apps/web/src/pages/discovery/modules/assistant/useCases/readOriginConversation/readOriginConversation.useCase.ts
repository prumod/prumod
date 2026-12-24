import type { Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type {
  AssistantOrigin,
  OriginConversationHeader,
  OriginRefusal,
} from "../../domain/assistantOrigin.js";

export type ReadOriginConversationException = OriginRefusal;

export type OriginReadContext = ActionContext<Company> & { readonly sessionId: string };

export class ReadOriginConversationUseCase {
  constructor(private readonly origin: AssistantOrigin) {}

  execute(
    context: OriginReadContext,
    input: { readonly conversationId: string },
  ): Promise<Result<OriginConversationHeader, ReadOriginConversationException>> {
    return this.origin.readConversationHeader({
      sessionId: context.sessionId,
      conversationId: input.conversationId,
      now: context.now,
    });
  }
}
