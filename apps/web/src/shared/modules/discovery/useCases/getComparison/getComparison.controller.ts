import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { accessRefusalResponse, approvedContext } from "../../../access/access.server.js";
import {
  createAccessContextRepositories,
  createServices,
} from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ENV } from "../../../../../env.server.js";
import { LoteComparison } from "../../domain/LoteComparison.value.js";
import { comparisonStatusOf } from "../../infra/incoming/http/refusalStatus.js";
import type { ComparisonOutcome } from "./getComparison.useCase.js";
import { getComparisonInputSchema } from "./getComparison.schema.js";

export const getComparison = createServerFn({ method: "GET" })
  .validator(getComparisonInputSchema)
  .handler(async ({ data }): Promise<ComparisonOutcome> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).getComparison.execute(
      { company: context.value.company, now: new Date() },
      LoteComparison.make(data.loteIds),
    );

    return result.match({
      ok: (lotes): ComparisonOutcome => ({ outcome: "shown", lotes }),
      err: (exception): ComparisonOutcome => {
        setResponseStatus(comparisonStatusOf(exception));

        return exception.match({
          ComparisonLoteNotFound: (e): ComparisonOutcome => ({
            outcome: "refused",
            reason: "notFound",
            radiusKm: e.radiusKm,
          }),
          ComparisonLoteOutsideRadius: (e): ComparisonOutcome => ({
            outcome: "refused",
            reason: "outsideRadius",
            radiusKm: e.radiusKm,
          }),
        });
      },
    });
  });
