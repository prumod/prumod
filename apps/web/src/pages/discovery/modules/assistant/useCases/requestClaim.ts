import { err, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../shared/modules/company/company.js";
import { lisbonDate } from "../../../../../shared/modules/discovery/discovery.js";
import { ConversationPositionConflict } from "../domain/exceptions/conversationPositionConflict.exception.js";
import type { ConversationRepository } from "../repos/conversation/conversation.repository.js";

export const REQUEST_CLAIM_MS = 3 * 60_000;

export async function withRequestClaim<T, E>(
  conversations: ConversationRepository,
  context: ActionContext<Company>,
  work: (until: Date) => Promise<Result<T, E>>,
  options: { readonly successEndsClaim: boolean } = { successEndsClaim: false },
): Promise<Result<T, E | ConversationPositionConflict>> {
  const companyId = context.company.id;
  const ownerUserId = context.actor.userId;
  const until = new Date(context.now.getTime() + REQUEST_CLAIM_MS);

  const claimed = await conversations.claimRequest({
    companyId,
    ownerUserId,
    usageDay: lisbonDate(context.now),
    now: context.now,
    until,
  });

  if (!claimed) return err(new ConversationPositionConflict());

  let result: Result<T, E> | undefined;

  try {
    result = await work(until);

    return result;
  } finally {
    if (!(options.successEndsClaim && result?.isOk)) {
      await conversations.releaseRequest(companyId, ownerUserId, until);
    }
  }
}
