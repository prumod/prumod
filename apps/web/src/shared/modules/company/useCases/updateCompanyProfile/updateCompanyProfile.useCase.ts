import { err, ok, Result } from "@prumod/shared/model";
import { Alvara } from "../../domain/Alvara.value.js";
import { SearchRadius } from "../../domain/SearchRadius.value.js";
import type { Company, CompanyProfileUpdate } from "../../domain/Company.entity.js";
import { InvalidCompanyProfile } from "../../domain/exceptions/invalidCompanyProfile.exception.js";
import { NothingToChange } from "../../domain/exceptions/nothingToChange.exception.js";
import type { CompanyRepository } from "../../repos/company/company.repository.js";
import { DataChange } from "../../../../actions/actions.js";
import type { ActionContext, PreparedChange, Step } from "../../../../actions/actions.js";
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

export type UpdateCompanyProfileException = InvalidCompanyProfile | NothingToChange;

/** What an update would do: the step that describes it, and the company to save when it applies. */
type ProfilePlan = {
  readonly company: Company;
  readonly step: Step;
  readonly toSave?: CompanyProfileUpdate;
};

/** The step the assistant records for a refused update: the exception's text and reason. */
export function profileRefusalStep(
  input: UpdateCompanyProfileInputDto,
  exception: UpdateCompanyProfileException,
): Step {
  return exception.match({
    InvalidCompanyProfile: (e): Step => ({
      action: "updateCompanyProfile",
      input,
      outcome: "refused",
      reason: "invalidInput",
      effect: e.message,
      dataChanges: [],
    }),
    NothingToChange: (e): Step => ({
      action: "updateCompanyProfile",
      input,
      outcome: "refused",
      reason: "nothingToChange",
      effect: e.message,
      dataChanges: [],
    }),
  });
}

/**
 * Updates the editable fields of the context's company (name, morada, radius and alvará)
 * and records one DataChange per modified field. Never changes the installation's location.
 */
export class UpdateCompanyProfileUseCase {
  constructor(private readonly companies: CompanyRepository) {}

  async execute(
    context: ActionContext<Company>,
    input: UpdateCompanyProfileInputDto,
  ): Promise<Result<UpdateCompanyProfileOutput, UpdateCompanyProfileException>> {
    const planned = this.plan(context, input, "applied");

    if (!planned.isOk) return err(planned.error);

    const { company, step, toSave } = planned.value;

    if (toSave !== undefined) await this.companies.save(toSave);

    return ok({ company, step });
  }

  /**
   * `execute` in two parts: the step an applied update gives, planned from the context's company,
   * and the save that applies it; a refusal has no save. A confirmation records the step first.
   */
  prepare(context: ActionContext<Company>, input: UpdateCompanyProfileInputDto): PreparedChange {
    return this.plan(context, input, "applied").match({
      ok: ({ step, toSave }): PreparedChange =>
        toSave === undefined ? { step } : { step, write: () => this.companies.save(toSave) },
      err: (exception): PreparedChange => ({ step: profileRefusalStep(input, exception) }),
    });
  }

  /** What `execute` would do with this input, with nothing saved (the assistant's «Confirmar?»). */
  preview(context: ActionContext<Company>, input: UpdateCompanyProfileInputDto): Step {
    return this.plan(context, input, "awaitingConfirmation").match({
      ok: (plan) => plan.step,
      err: (exception) => profileRefusalStep(input, exception),
    });
  }

  private plan(
    context: ActionContext<Company>,
    input: UpdateCompanyProfileInputDto,
    outcome: "applied" | "awaitingConfirmation",
  ): Result<ProfilePlan, UpdateCompanyProfileException> {
    const invalid = () => err(new InvalidCompanyProfile());

    const parsed = updateCompanyProfileInputSchema.safeParse(input);

    if (!parsed.success) return invalid();

    const patch = parsed.data;

    const values = Result.combine({
      radius:
        patch.radiusKm === undefined ? ok(undefined) : SearchRadius.make.result(patch.radiusKm),
      alvara: patch.alvara === undefined ? ok(undefined) : Alvara.make.result(patch.alvara),
    });

    if (!values.isOk) return invalid();

    const update = context.company.updateProfile({
      name: patch.name,
      morada: patch.morada,
      radius: values.value.radius,
      alvara: values.value.alvara,
    });

    if (!update.isOk) return invalid();

    const { company, changes } = update.value;

    if (changes.length === 0) return err(new NothingToChange());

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

    return ok({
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
    });
  }
}
