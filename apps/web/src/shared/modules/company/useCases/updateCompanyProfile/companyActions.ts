import type { ActionContext, ActionEntry } from "../../../../actions/actions.js";
import type { Company } from "../../domain/Company.entity.js";
import {
  updateCompanyProfileInputSchema,
  type UpdateCompanyProfileInputDto,
} from "./updateCompanyProfile.schema.js";
import {
  profileRefusalStep,
  type UpdateCompanyProfileUseCase,
} from "./updateCompanyProfile.useCase.js";

/** Registers the company module's actions for the shared ActionCatalogue. */
export function companyActions(
  updateCompanyProfile: UpdateCompanyProfileUseCase,
): readonly ActionEntry<ActionContext<Company>, unknown>[] {
  const entry: ActionEntry<ActionContext<Company>, UpdateCompanyProfileInputDto> = {
    name: "updateCompanyProfile",
    kind: "data",
    description:
      "Atualiza o nome, a morada, o alvará ou o raio de pesquisa (1 a 200 km) da empresa.",
    inputSchema: updateCompanyProfileInputSchema,
    async execute(context, input) {
      const result = await updateCompanyProfile.execute(context, input);

      return result.match({
        ok: ({ step }) => step,
        err: (exception) => profileRefusalStep(input, exception),
      });
    },
    preview: (context, input) => updateCompanyProfile.preview(context, input),
    prepare: (context, input) => updateCompanyProfile.prepare(context, input),
  };

  // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute.
  return [entry as ActionEntry<ActionContext<Company>, unknown>];
}
