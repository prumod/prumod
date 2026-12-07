import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import type { AlvaraEntry, Company } from "../../company.js";
import { accessRefusalResponse, approvedContext } from "../../../access/access.server.js";
import type { RefusalReason, StepOutcome } from "../../../../actions/actions.js";
import { HttpStatus, type HttpStatusCode } from "../../../../api/httpStatus.js";
import { updateCompanyProfileStatusOf } from "../../infra/incoming/http/refusalStatus.js";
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

function refused(status: HttpStatusCode, error: string) {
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

    if (!parsed.success) {
      throw refused(HttpStatus.BadRequest, "Os dados do perfil da empresa são inválidos.");
    }

    const result = await createServices(context.value.database, ENV).updateCompanyProfile.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
      },
      parsed.data,
    );

    return result.match({
      ok: ({ company, step }): UpdateCompanyProfileOutputDto => ({
        profile: toViewModel(company),
        outcome: step.outcome,
        reason: step.reason,
        message: step.effect,
      }),
      err: (exception) =>
        exception.match({
          InvalidCompanyProfile: (e) => {
            throw refused(updateCompanyProfileStatusOf(e), e.message);
          },
          // A refusal sets its HTTP status and returns its typed body: the company is unchanged, so
          // its profile is too, and the page shows the message.
          NothingToChange: (e): UpdateCompanyProfileOutputDto => {
            setResponseStatus(updateCompanyProfileStatusOf(e));

            return {
              profile: toViewModel(context.value.company),
              outcome: "refused",
              reason: "nothingToChange",
              message: e.message,
            };
          },
        }),
    });
  });
