import type { AssistantMode } from "../../domain/assistantMode.js";

/** The person's choices for the assistant, stored per person (design «Data model», Person-private). */
export interface AssistantPreferenceRepository {
  /** The person's mode; «Confirmar» when they never chose one. */
  modeOf(companyId: string, ownerUserId: string): Promise<AssistantMode>;

  /** Records the person's mode, replacing the earlier one. */
  setMode(companyId: string, ownerUserId: string, mode: AssistantMode): Promise<void>;
}
