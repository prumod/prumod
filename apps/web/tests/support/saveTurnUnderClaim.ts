import type {
  ConversationRepository,
  SaveTurnRecord,
} from "../../src/pages/discovery/modules/assistant/assistant.js";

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
