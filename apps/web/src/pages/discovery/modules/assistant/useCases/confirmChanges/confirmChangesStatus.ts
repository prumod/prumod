import type { ConfirmChangesException } from "./confirmChanges.useCase.js";

/**
 * The HTTP status of a failed confirmation. Both ways it fails mean the pending changes it answers
 * are no longer the conversation's, so the page reloads the conversation (design «Assistant loop», A30).
 */
export function confirmChangesStatusOf(exception: ConfirmChangesException): 409 {
  return exception.match({
    ChangeNotPending: (): 409 => 409,
    ConversationPositionConflict: (): 409 => 409,
  });
}
