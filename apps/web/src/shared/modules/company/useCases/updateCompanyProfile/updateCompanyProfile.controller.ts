import { createServerFn } from "@tanstack/react-start";
import type { AlvaraEntry, Company } from "../../company.js";
import { accessRefusalResponse, approvedContext } from "../../../access/access.server.js";
import type { RefusalReason, StepOutcome } from "../../../../actions/actions.js";
import {
  updateCompanyProfileInputSchema,
  type UpdateCompanyProfileInputDto,
} from "./updateCompanyProfile.schema.js";
import {
  createAccessContextRepositories,
  createServices,
} from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ENV } from "../../../../../env.server.js";

/** Editable and fixed fields shown on the company profile page. */
export type CompanyProfileViewModel = {
  readonly name: string;
  readonly morada: string;
  readonly locationLabel: string;
  readonly radiusKm: number;
  readonly alvara: readonly AlvaraEntry[];
};

export type UpdateCompanyProfileOutputDto = {
  readonly profile: CompanyProfileViewModel;
  readonly outcome: StepOutcome;
  readonly reason?: RefusalReason;
  readonly message: string;
};

function toViewModel(company: Company): CompanyProfileViewModel {
  return {
    name: company.name,
    morada: company.morada,
    locationLabel: company.location.value,
    radiusKm: company.radius,
    alvara: company.alvara.entries,
  };
}

function refused(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export const getCompanyProfile = createServerFn({ method: "GET" }).handler(
  async (): Promise<CompanyProfileViewModel> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    return toViewModel(context.value.company);
  },
);

export const updateCompanyProfile = createServerFn({ method: "POST" })
  .validator((raw: UpdateCompanyProfileInputDto) => raw)
  .handler(async ({ data }): Promise<UpdateCompanyProfileOutputDto> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const parsed = updateCompanyProfileInputSchema.safeParse(data);

    if (!parsed.success) throw refused(400, "Os dados do perfil da empresa são inválidos.");

    const result = await createServices(context.value.database, ENV).updateCompanyProfile.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
      },
      parsed.data,
    );

    if (result.step.outcome === "refused" && result.step.reason === "invalidInput")
      throw refused(400, result.step.effect);

    return {
      profile: toViewModel(result.company),
      outcome: result.step.outcome,
      reason: result.step.reason,
      message: result.step.effect,
    };
  });
