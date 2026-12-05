import { createServerFn } from "@tanstack/react-start";
import { PlaceCatalogue } from "@prumod/shared/places";
import { approvedContext } from "../../../access/access.server.js";
import { discoverySearchSchema } from "./discoverySearch.schema.functions.js";
import type { LoteList } from "../../domain/loteList.js";
import type { SearchProfile } from "../../domain/searchProfile.js";
import { DrizzleLoteRepository } from "../../repos/lote/DrizzleLoteRepository.server.js";
import { DrizzleRecolhaRepository } from "../../repos/recolha/DrizzleRecolhaRepository.server.js";
import { ListLotesUseCase } from "./listLotes.useCase.js";

/** The lotes within the radius that the search keeps, and the profile of the company that the search used. */
export type ListLotesResponse = { profile: SearchProfile; list: LoteList };

export const listLotes = createServerFn({ method: "GET" })
  .validator(discoverySearchSchema)
  .handler(async ({ data }): Promise<ListLotesResponse> => {
    const context = await approvedContext();

    const list = await new ListLotesUseCase({
      lotes: new DrizzleLoteRepository(context.database),
      recolhas: new DrizzleRecolhaRepository(context.database),
      places: PlaceCatalogue.caop2025(),
    }).execute({ company: context.company, now: new Date() }, data);

    return { profile: context.company.profile(), list };
  });
