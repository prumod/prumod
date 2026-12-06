import { Spy } from "@prumod/shared/model";
import { DEFAULT_ASSISTANT_MODE, type AssistantMode } from "../../domain/assistantMode.js";
import type { AssistantPreferenceRepository } from "./assistantPreference.repository.js";

/**
 * Holds each person's assistant mode in memory as the table does: one row per person (the primary
 * key is the user), which names the company it was chosen in. A choice in another company
 * replaces it.
 */
export class InMemoryAssistantPreferenceRepositorySpy
  extends Spy<AssistantPreferenceRepository>
  implements AssistantPreferenceRepository
{
  private readonly rows = new Map<string, { companyId: string; mode: AssistantMode }>();

  async modeOf(companyId: string, ownerUserId: string) {
    this.record("modeOf", companyId, ownerUserId);

    const row = this.rows.get(ownerUserId);

    return row?.companyId === companyId ? row.mode : DEFAULT_ASSISTANT_MODE;
  }

  async setMode(companyId: string, ownerUserId: string, mode: AssistantMode) {
    this.record("setMode", companyId, ownerUserId, mode);
    this.rows.set(ownerUserId, { companyId, mode });
  }

  /** Simulates account removal (`ON DELETE CASCADE` on the preference row). */
  removeAccount(ownerUserId: string): void {
    this.rows.delete(ownerUserId);
  }
}
