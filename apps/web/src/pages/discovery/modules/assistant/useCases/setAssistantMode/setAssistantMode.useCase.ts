import { ok, type Result } from "@prumod/shared/model";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { AssistantMode } from "../../domain/assistantMode.js";
import type { AssistantPreferenceRepository } from "../../repos/assistantPreference/assistantPreference.repository.js";
import type { SetAssistantModeInputDto } from "./setAssistantMode.schema.js";

/**
 * Stores what the person chose in «Opções» for the assistant's data changes (PRD story 45). It is
 * the person's alone: the assistant has no action that changes it.
 */
export class SetAssistantModeUseCase {
  constructor(private readonly preferences: AssistantPreferenceRepository) {}

  async execute(
    context: ActionContext<Company>,
    input: SetAssistantModeInputDto,
  ): Promise<Result<AssistantMode>> {
    await this.preferences.setMode(context.company.id, context.actor.userId, input.mode);

    return ok(input.mode);
  }
}
