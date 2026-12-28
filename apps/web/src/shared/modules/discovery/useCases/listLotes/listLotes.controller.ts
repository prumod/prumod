import { createServerFn } from "@tanstack/react-start";
import { accessRefusalResponse, approvedContext } from "../../../access/access.server.js";
import { discoverySearchSchema } from "./discoverySearch.schema.controller.js";
import type { LoteList } from "../../domain/loteList.js";
import type { SearchProfile } from "../../domain/searchProfile.js";
import {
  createAccessContextRepositories,
  createServices,
} from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ENV } from "../../../../../env.server.js";
import { inputOf } from "../../../../api/serverFunction.js";

/** The lotes within the radius that the search keeps, and the profile of the company that the search used. */
export type ListLotesOutputDto = { profile: SearchProfile; list: LoteList };

export const listLotes = createServerFn({ method: "GET" })
  .validator(inputOf(discoverySearchSchema))
  .handler(async ({ data }): Promise<ListLotesOutputDto> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).listLotes.execute(
      { company: context.value.company, now: new Date() },
      data,
    );

    return {
      profile: context.value.company.profile(),
      list: result.match({ ok: (list) => list, err: (error: never) => error }),
    };
  });
