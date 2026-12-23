import type { AssistantMode } from "../../domain/assistantMode.js";

export interface AssistantPreferenceRepository {
  modeOf(companyId: string, ownerUserId: string): Promise<AssistantMode>;

  setMode(companyId: string, ownerUserId: string, mode: AssistantMode): Promise<void>;
}
