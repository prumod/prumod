import { ok, Result } from "@prumod/shared/model";
import { Alvara } from "../../domain/Alvara.value.js";
import { SearchRadius } from "../../domain/SearchRadius.value.js";
import type { Company, CompanyProfileUpdate } from "../../domain/Company.entity.js";
import type { CompanyRepository } from "../../repos/company/company.repository.js";
import { DataChange } from "../../../../actions/actions.js";
import type { ActionContext, Step } from "../../../../actions/actions.js";
import {
  presentCompanyChange,
  presentUpdateCompanyProfilePending,
  presentUpdateCompanyProfileStep,
} from "./updateCompanyProfile.mapper.js";
import {
  updateCompanyProfileInputSchema,
  type UpdateCompanyProfileInputDto,
} from "./updateCompanyProfile.schema.js";

export type UpdateCompanyProfileOutput = {
  readonly company: Company;
  readonly step: Step;
};

/** What an update would do: the step that describes it, and the company to save when it applies. */
type ProfilePlan = {
  readonly company: Company;
  readonly step: Step;
  readonly toSave?: CompanyProfileUpdate;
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
    const { company, step, toSave } = this.plan(context, input, "applied");

    if (toSave !== undefined) await this.companies.save(toSave);

    return { company, step };
  }

  /** What `execute` would do with this input, with nothing saved (the assistant's «Confirmar?»). */
  preview(context: ActionContext<Company>, input: UpdateCompanyProfileInputDto): Step {
    return this.plan(context, input, "awaitingConfirmation").step;
  }

  private plan(
    context: ActionContext<Company>,
    input: UpdateCompanyProfileInputDto,
    outcome: "applied" | "awaitingConfirmation",
  ): ProfilePlan {
    const invalid = (patch: UpdateCompanyProfileInputDto): ProfilePlan => ({
      company: context.company,
      step: {
        action: "updateCompanyProfile",
        input: patch,
        outcome: "refused",
        reason: "invalidInput",
        effect: "Os dados do perfil da empresa são inválidos.",
        dataChanges: [],
      },
    });

    const parsed = updateCompanyProfileInputSchema.safeParse(input);

    if (!parsed.success) return invalid(input);

    const patch = parsed.data;

    const values = Result.combine({
      radius:
        patch.radiusKm === undefined ? ok(undefined) : SearchRadius.make.result(patch.radiusKm),
      alvara: patch.alvara === undefined ? ok(undefined) : Alvara.make.result(patch.alvara),
    });

    if (!values.isOk) return invalid(patch);

    const update = context.company.updateProfile({
      name: patch.name,
      morada: patch.morada,
      radius: values.value.radius,
      alvara: values.value.alvara,
    });

    if (!update.isOk) return invalid(patch);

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

    const dataChanges = changes.map((change) =>
      DataChange.make({
        entity: "company",
        entityId: company.id,
        field: change.field,
        oldValue: change.oldValue,
        newValue: change.newValue,
        ...presentCompanyChange(change),
      }),
    );

    return {
      company,
      toSave: update.value,
      step: {
        action: "updateCompanyProfile",
        input: patch,
        outcome,
        effect:
          outcome === "applied"
            ? presentUpdateCompanyProfileStep(dataChanges)
            : presentUpdateCompanyProfilePending(dataChanges),
        dataChanges,
      },
    };
  }
}
