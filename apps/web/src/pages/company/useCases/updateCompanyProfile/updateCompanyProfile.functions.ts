import { createServerFn } from "@tanstack/react-start";
import type { AlvaraEntry, Company } from "../../../../server/modules/company/company.js";
import { DrizzleCompanyRepository } from "../../../../server/modules/company/company.server.js";
import { approvedContext } from "../../../../server/modules/access/context.server.js";
import type { RefusalReason, StepOutcome } from "../../../../shared/actions/actions.js";
import {
  updateCompanyProfileInputSchema,
  type UpdateCompanyProfileInput,
} from "./updateCompanyProfile.schema.js";
import { UpdateCompanyProfileUseCase } from "./updateCompanyProfile.useCase.js";

/** Editable and fixed fields shown on the company profile page. */
export type CompanyProfileFormData = {
  readonly name: string;
  readonly morada: string;
  readonly locationLabel: string;
  readonly radiusKm: number;
  readonly alvara: readonly AlvaraEntry[];
};

export type UpdateCompanyProfileResponse = {
  readonly profile: CompanyProfileFormData;
  readonly outcome: StepOutcome;
  readonly reason?: RefusalReason;
  readonly message: string;
};

function toFormData(company: Company): CompanyProfileFormData {
  return {
    name: company.name,
    morada: company.morada,
    locationLabel: company.location.label,
    radiusKm: company.radius.km,
    alvara: company.alvara.entries,
  };
}

function refused(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export const getCompanyProfile = createServerFn({ method: "GET" }).handler(
  async (): Promise<CompanyProfileFormData> => {
    const context = await approvedContext();

    return toFormData(context.company);
  },
);

export const updateCompanyProfile = createServerFn({ method: "POST" })
  .validator((raw: UpdateCompanyProfileInput) => raw)
  .handler(async ({ data }): Promise<UpdateCompanyProfileResponse> => {
    const context = await approvedContext({ write: true });
    const parsed = updateCompanyProfileInputSchema.safeParse(data);

    if (!parsed.success) throw refused(400, "Os dados do perfil da empresa são inválidos.");

    const useCase = new UpdateCompanyProfileUseCase(new DrizzleCompanyRepository(context.database));

    const result = await useCase.execute(
      {
        company: context.company,
        actor: { kind: "person", userId: context.user.id },
        now: new Date(),
      },
      parsed.data,
    );

    if (result.step.outcome === "refused" && result.step.reason === "invalidInput")
      throw refused(400, result.step.effect);

    return {
      profile: toFormData(result.company),
      outcome: result.step.outcome,
      reason: result.step.reason,
      message: result.step.effect,
    };
  });
