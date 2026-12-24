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
import { validInput } from "../../../../api/validInput.js";

/** The lotes of a comparison for an approved person, limited by the company's radius. */
export const getComparison = createServerFn({ method: "GET" })
  .validator(validInput(getComparisonInputSchema))
  .handler(async ({ data }): Promise<ComparisonOutcome> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).getComparison.execute(
      { company: context.value.company, now: new Date() },
      // The boundary schema already keeps 2 to 4 distinct ids, so the value object accepts them.
      LoteComparison.make(data.loteIds),
    );

    // A refusal sets its HTTP status and returns its typed body. The page branches on outcome, so
    // the query resolves with the refusal rather than failing and retrying.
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
