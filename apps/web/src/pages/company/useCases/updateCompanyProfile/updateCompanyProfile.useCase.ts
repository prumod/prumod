import { Alvara, Radius } from "../../../../server/modules/company/company.js";
import type { Company, CompanyRepository } from "../../../../server/modules/company/company.js";
import { DataChange } from "../../../../shared/actions/actions.js";
import type { ActionContext, Step } from "../../../../shared/actions/actions.js";
import { presentUpdateCompanyProfileStep } from "./updateCompanyProfile.presenter.js";
import {
  updateCompanyProfileInputSchema,
  type UpdateCompanyProfileInput,
} from "./updateCompanyProfile.schema.js";

export type UpdateCompanyProfileResult = {
  readonly company: Company;
  readonly step: Step;
};

/**
 * Updates the editable fields of the context's company (name, morada, radius and alvará)
 * and records one DataChange per modified field. Never changes the installation's location.
 */
export class UpdateCompanyProfileUseCase {
  constructor(private readonly companies: CompanyRepository) {}

  async execute(
    context: ActionContext<Company>,
    input: UpdateCompanyProfileInput,
  ): Promise<UpdateCompanyProfileResult> {
    const parsed = updateCompanyProfileInputSchema.safeParse(input);

    if (!parsed.success) {
      return {
        company: context.company,
        step: {
          action: "updateCompanyProfile",
          input,
          outcome: "refused",
          reason: "invalidInput",
          effect: "Os dados do perfil da empresa são inválidos.",
          dataChanges: [],
        },
      };
    }

    const patch = parsed.data;

    const update = context.company.updateProfile({
      name: patch.name,
      morada: patch.morada,
      radius: patch.radiusKm === undefined ? undefined : Radius.of(patch.radiusKm),
      alvara: patch.alvara === undefined ? undefined : Alvara.of(patch.alvara),
    });

    const { company, changes } = update;

    if (changes.length === 0) {
      return {
        company: context.company,
        step: {
          action: "updateCompanyProfile",
          input: patch,
          outcome: "refused",
          reason: "nothingToChange",
          effect: "O perfil da empresa não tem alterações para guardar.",
          dataChanges: [],
        },
      };
    }

    await this.companies.save(update);

    const dataChanges = changes.map((change) =>
      DataChange.of({
        entity: "company",
        entityId: company.id,
        field: change.field,
        oldValue: change.oldValue,
        newValue: change.newValue,
      }),
    );

    return {
      company,
      step: {
        action: "updateCompanyProfile",
        input: patch,
        outcome: "applied",
        effect: presentUpdateCompanyProfileStep(dataChanges),
        dataChanges,
      },
    };
  }
}
