import type { Company } from "../../server/modules/company/company.js";
import type { ActionContext, ActionEntry } from "../../shared/actions/actions.js";
import { presentUpdateCompanyProfileStep } from "./useCases/updateCompanyProfile/updateCompanyProfile.presenter.js";
import {
  updateCompanyProfileInputSchema,
  type UpdateCompanyProfileInput,
} from "./useCases/updateCompanyProfile/updateCompanyProfile.schema.js";
import {
  UpdateCompanyProfileUseCase,
  type UpdateCompanyProfileResult,
} from "./useCases/updateCompanyProfile/updateCompanyProfile.useCase.js";

export {
  presentUpdateCompanyProfileStep,
  updateCompanyProfileInputSchema,
  UpdateCompanyProfileUseCase,
};

export type { UpdateCompanyProfileInput, UpdateCompanyProfileResult };

/** Registers the company module's actions for the shared ActionCatalogue. */
export function companyActions(
  updateCompanyProfile: UpdateCompanyProfileUseCase,
): readonly ActionEntry<ActionContext<Company>, unknown>[] {
  const entry: ActionEntry<ActionContext<Company>, UpdateCompanyProfileInput> = {
    name: "updateCompanyProfile",
    kind: "data",
    description:
      "Atualiza o nome, a morada, o alvará ou o raio de pesquisa (1 a 200 km) da empresa.",
    inputSchema: updateCompanyProfileInputSchema,
    async execute(context, input) {
      const { step } = await updateCompanyProfile.execute(context, input);

      return step;
    },
  };

  // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute.
  return [entry as ActionEntry<ActionContext<Company>, unknown>];
}
