import type { ConfirmChangesException } from "./confirmChanges.useCase.js";

/**
 * The HTTP status of each way a confirmation fails: both mean the pending changes it answers are
 * no longer the conversation's, so the page reloads the conversation (design «Assistant loop», A30).
 */
export const confirmChangesStatus = {
  ChangeNotPending: 409,
  ConversationPositionConflict: 409,
} as const satisfies Record<ConfirmChangesException["_tag"], number>;
