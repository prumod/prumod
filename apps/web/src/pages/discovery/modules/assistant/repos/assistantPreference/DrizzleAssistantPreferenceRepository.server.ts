import type { Database } from "@prumod/db";
import { and, eq } from "drizzle-orm";
import {
  assistantModeSchema,
  DEFAULT_ASSISTANT_MODE,
  type AssistantMode,
} from "../../domain/assistantMode.js";
import { assistantPreferenceTable } from "../../infra/outgoing/drizzle/assistantPreferenceTable.server.js";
import type { AssistantPreferenceRepository } from "./assistantPreference.repository.js";

/** Drizzle/Neon HTTP adapter of the person's assistant preferences, scoped by company and person. */
export class DrizzleAssistantPreferenceRepository implements AssistantPreferenceRepository {
  constructor(private readonly db: Database) {}

  async modeOf(companyId: string, ownerUserId: string): Promise<AssistantMode> {
    const [row] = await this.db
      .select({ mode: assistantPreferenceTable.mode })
      .from(assistantPreferenceTable)
      .where(
        and(
          eq(assistantPreferenceTable.companyId, companyId),
          eq(assistantPreferenceTable.userId, ownerUserId),
        ),
      )
      .limit(1);

    return row === undefined ? DEFAULT_ASSISTANT_MODE : assistantModeSchema.parse(row.mode);
  }

  async setMode(companyId: string, ownerUserId: string, mode: AssistantMode): Promise<void> {
    await this.db
      .insert(assistantPreferenceTable)
      .values({ userId: ownerUserId, companyId, mode })
      .onConflictDoUpdate({
        target: assistantPreferenceTable.userId,
        set: { companyId, mode, updatedAt: new Date() },
      });
  }
}
