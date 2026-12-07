import { createServerFn } from "@tanstack/react-start";
import { accessRefusalResponse, approvedContext } from "../../../access/access.server.js";
import {
  createAccessContextRepositories,
  createServices,
} from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ENV } from "../../../../../env.server.js";
import { LoteComparison } from "../../domain/LoteComparison.value.js";
import type { ComparisonOutcome } from "./getComparison.useCase.js";
import { getComparisonInputSchema } from "./getComparison.schema.js";

/** The lotes of a comparison for an approved person, limited by the company's radius. */
export const getComparison = createServerFn({ method: "GET" })
  .validator(getComparisonInputSchema)
  .handler(async ({ data }): Promise<ComparisonOutcome> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).getComparison.execute(
      { company: context.value.company, now: new Date() },
      // The boundary schema already keeps 2 to 4 distinct ids, so the value object accepts them.
      LoteComparison.make(data.loteIds),
    );

    // A refusal is data the page shows (outcome «refused» with the reason), not an HTTP error.
    return result.match({
      ok: (lotes): ComparisonOutcome => ({ outcome: "shown", lotes }),
      err: (exception): ComparisonOutcome =>
        exception.match({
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
        }),
    });
  });
