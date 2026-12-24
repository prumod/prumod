import { Spy } from "@prumod/shared/model";
import { DEFAULT_ASSISTANT_MODE, type AssistantMode } from "../../domain/assistantMode.js";
import type { AssistantPreferenceRepository } from "./assistantPreference.repository.js";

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

  removeAccount(ownerUserId: string): void {
    this.rows.delete(ownerUserId);
  }
}
