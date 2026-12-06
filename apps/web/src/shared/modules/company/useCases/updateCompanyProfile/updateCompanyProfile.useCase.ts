import { ok, Result } from "@prumod/shared/model";
import { Alvara } from "../../domain/Alvara.value.js";
import { SearchRadius } from "../../domain/SearchRadius.value.js";
import type { Company } from "../../domain/Company.entity.js";
import type { CompanyRepository } from "../../repos/company/company.repository.js";
import { DataChange } from "../../../../actions/actions.js";
import type { ActionContext, Step } from "../../../../actions/actions.js";
import { presentUpdateCompanyProfileStep } from "./updateCompanyProfile.mapper.js";
import {
  updateCompanyProfileInputSchema,
  type UpdateCompanyProfileInputDto,
} from "./updateCompanyProfile.schema.js";

export type UpdateCompanyProfileOutput = {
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
    input: UpdateCompanyProfileInputDto,
  ): Promise<UpdateCompanyProfileOutput> {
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

    const values = Result.combine({
      radius:
        patch.radiusKm === undefined ? ok(undefined) : SearchRadius.make.result(patch.radiusKm),
      alvara: patch.alvara === undefined ? ok(undefined) : Alvara.make.result(patch.alvara),
    });

    if (!values.isOk) {
      return {
        company: context.company,
        step: {
          action: "updateCompanyProfile",
          input: patch,
          outcome: "refused",
          reason: "invalidInput",
          effect: "Os dados do perfil da empresa são inválidos.",
          dataChanges: [],
        },
      };
    }

    const update = context.company.updateProfile({
      name: patch.name,
      morada: patch.morada,
      radius: values.value.radius,
      alvara: values.value.alvara,
    });

    if (!update.isOk) {
      return {
        company: context.company,
        step: {
          action: "updateCompanyProfile",
          input: patch,
          outcome: "refused",
          reason: "invalidInput",
          effect: "Os dados do perfil da empresa são inválidos.",
          dataChanges: [],
        },
      };
    }

    const { company, changes } = update.value;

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

    await this.companies.save(update.value);

    const dataChanges = changes.map((change) =>
      DataChange.make({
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
