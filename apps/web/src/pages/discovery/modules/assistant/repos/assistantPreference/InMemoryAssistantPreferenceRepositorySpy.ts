import { Spy } from "@prumod/shared/model";
import { DEFAULT_ASSISTANT_MODE, type AssistantMode } from "../../domain/assistantMode.js";
import type { AssistantPreferenceRepository } from "./assistantPreference.repository.js";

/** Holds each person's assistant mode in memory, scoped by company and person as the table is. */
export class InMemoryAssistantPreferenceRepositorySpy
  extends Spy<AssistantPreferenceRepository>
  implements AssistantPreferenceRepository
{
  private readonly modes = new Map<string, AssistantMode>();

  private static keyOf(companyId: string, ownerUserId: string) {
    return `${companyId}:${ownerUserId}`;
  }

  async modeOf(companyId: string, ownerUserId: string) {
    this.record("modeOf", companyId, ownerUserId);

    return (
      this.modes.get(InMemoryAssistantPreferenceRepositorySpy.keyOf(companyId, ownerUserId)) ??
      DEFAULT_ASSISTANT_MODE
    );
  }

  async setMode(companyId: string, ownerUserId: string, mode: AssistantMode) {
    this.record("setMode", companyId, ownerUserId, mode);
    this.modes.set(InMemoryAssistantPreferenceRepositorySpy.keyOf(companyId, ownerUserId), mode);
  }

  /** Simulates account removal (`ON DELETE CASCADE` on the preference row). */
  removeAccount(ownerUserId: string): void {
    for (const key of this.modes.keys()) {
      if (key.endsWith(`:${ownerUserId}`)) this.modes.delete(key);
    }
  }
}
