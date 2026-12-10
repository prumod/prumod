import type { Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type {
  AssistantOrigin,
  OriginConversationHeader,
  OriginRefusal,
} from "../../domain/assistantOrigin.js";

export type ReadOriginConversationException = OriginRefusal;

/** The person's session id travels with the context, because the origin judges the session itself. */
export type OriginReadContext = ActionContext<Company> & { readonly sessionId: string };

/**
 * The person asks for one of their own conversations through the assistant origin, and gets its
 * header, verified by the origin against the session, the approved access and the conversation's
 * ownership. It reads only: no model call, no write.
 */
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
