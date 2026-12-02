import { createServerFn } from "@tanstack/react-start";
import { PlaceCatalogue } from "@prumod/shared/places";
import { approvedContext } from "../../../../server/modules/access/context.server.js";
import type { LoteList } from "../../domain/loteList.js";
import type { SearchProfile } from "../../domain/searchProfile.js";
import { DrizzleLoteRepository } from "../../infra/lote.repository.server.js";
import { ListLotesUseCase } from "./listLotes.useCase.js";

/** The lotes within the radius, and the profile of the company that the search used. */
export type ListLotesResponse = { profile: SearchProfile; list: LoteList };

export const listLotes = createServerFn({ method: "GET" }).handler(
  async (): Promise<ListLotesResponse> => {
    const context = await approvedContext();

    const list = await new ListLotesUseCase({
      lotes: new DrizzleLoteRepository(context.database),
      places: PlaceCatalogue.caop2025(),
    }).execute({ company: context.company, now: new Date() });

    return { profile: context.company.profile(), list };
  },
);
