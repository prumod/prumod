import type {
  ConversationRepository,
  SaveTurnRecord,
} from "../../src/pages/discovery/modules/assistant/assistant.js";

/**
 * Saves a turn the way a send does: the request first claims the conversation for the turn's own
 * lease, and `saveTurn` then refuses a turn whose claim is not held (review E, finding 2).
 */
export async function saveTurnUnderClaim(
  conversations: ConversationRepository,
  turn: SaveTurnRecord,
) {
  await conversations.claimRequest({
    companyId: turn.companyId,
    ownerUserId: turn.ownerUserId,
    usageDay: turn.usageDay,
    now: turn.message.createdAt,
    until: turn.claimUntil,
  });

  return conversations.saveTurn(turn);
}
