import { err, type Result } from "@prumod/shared/model";
import type { ActionContext } from "../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../shared/modules/company/company.js";
import { lisbonDate } from "../../../../../shared/modules/discovery/discovery.js";
import { ConversationPositionConflict } from "../domain/exceptions/conversationPositionConflict.exception.js";
import type { ConversationRepository } from "../repos/conversation/conversation.repository.js";

/** How long a claim holds the conversation when its request never ends it, for example after a crash. */
export const REQUEST_CLAIM_MS = 3 * 60_000;

/**
 * Runs `work` while the person's conversation is claimed, so one request at a time changes it
 * (design «One request at a time per conversation»). A claim that another request holds refuses
 * the work with ConversationPositionConflict (409). The work gets the claim's end, which names the
 * claim. A failed work always ends the claim, so a failed request, Reverter or «Nova conversa» does
 * not hold the conversation. A work that succeeds ends the claim itself when `successEndsClaim`
 * holds (a turn or a confirmation ends it in the same write as its reply, with no more subrequest);
 * otherwise the claim ends here too.
 */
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

  const release = () => conversations.releaseRequest(companyId, ownerUserId, until);

  const result = await work(until).catch(async (error: Error) => {
    // The work's own error is the one reported: a release that fails too must not replace it, and
    // the claim then ends by itself at `until`.
    await release().catch((releaseError: Error) => {
      console.error(
        JSON.stringify({
          event: "assistant_claim_release_failed",
          errorClass: releaseError.name,
        }),
      );
    });

    throw error;
  });

  if (!(options.successEndsClaim && result.isOk)) await release();

  return result;
}
