import { ok, type Result } from "@prumod/shared/model";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { AssistantMode } from "../../domain/assistantMode.js";
import type { AssistantPreferenceRepository } from "../../repos/assistantPreference/assistantPreference.repository.js";
import type { SetAssistantModeInputDto } from "./setAssistantMode.schema.js";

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
