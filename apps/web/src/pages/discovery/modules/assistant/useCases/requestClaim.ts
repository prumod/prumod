import { err, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../shared/modules/company/company.js";
import { lisbonDate } from "../../../../../shared/modules/discovery/discovery.js";
import { ConversationPositionConflict } from "../domain/exceptions/conversationPositionConflict.exception.js";
import type { ConversationRepository } from "../repos/conversation/conversation.repository.js";

/** How long a claim holds the conversation when its request never ends it, for example after a crash. */
const CLAIM_MS = 3 * 60_000;

/**
 * Runs `work` while the person's conversation is claimed, so one request at a time changes it
 * (design «One request at a time per conversation»). A claim that another request holds refuses
 * the work with ConversationPositionConflict (409). The claim ends when the work ends, also when
 * the work fails, so a failed Reverter or «Nova conversa» does not hold the conversation.
 */
export async function withRequestClaim<T>(
  conversations: ConversationRepository,
  context: ActionContext<Company>,
  work: () => Promise<Result<T, ConversationPositionConflict>>,
): Promise<Result<T, ConversationPositionConflict>> {
  const companyId = context.company.id;
  const ownerUserId = context.actor.userId;
  const until = new Date(context.now.getTime() + CLAIM_MS);

  const claimed = await conversations.claimRequest({
    companyId,
    ownerUserId,
    usageDay: lisbonDate(context.now),
    now: context.now,
    until,
  });

  if (!claimed) return err(new ConversationPositionConflict());

  try {
    return await work();
  } finally {
    await conversations.releaseRequest(companyId, ownerUserId, until);
  }
}
