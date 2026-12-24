import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { accessRefusalResponse, approvedContext } from "../../../access/access.server.js";
import type { RefusalReason, StepOutcome } from "../../../../actions/actions.js";
import { categoriaStatusOf } from "../../infra/incoming/http/refusalStatus.js";
import { setLoteCategoriaInputSchema } from "./setLoteCategoria.schema.js";
import { setLoteCategoriaRefusalStep } from "./setLoteCategoria.useCase.js";
import {
  createAccessContextRepositories,
  createServices,
} from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ENV } from "../../../../../env.server.js";
import { validInput } from "../../../../api/validInput.js";

export type SetLoteCategoriaOutputDto = {
  readonly outcome: StepOutcome;
  readonly reason?: RefusalReason;
  /** The Portuguese text of what happened; for a refusal, why. */
  readonly message: string;
};

/** The company's own categoria of a lote, or «Repor categoria do CPV» with a null categoria. */
export const setLoteCategoria = createServerFn({ method: "POST" })
  .validator(validInput(setLoteCategoriaInputSchema))
  .handler(async ({ data }): Promise<SetLoteCategoriaOutputDto> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).setLoteCategoria.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
      },
      data,
    );

    // A refusal sets its HTTP status and returns its typed body: the step the page already shows.
    const step = result.match({
      ok: ({ step }) => step,
      err: (exception) => {
        setResponseStatus(categoriaStatusOf(exception));

        return setLoteCategoriaRefusalStep(data, exception);
      },
    });

    return { outcome: step.outcome, reason: step.reason, message: step.effect };
  });
