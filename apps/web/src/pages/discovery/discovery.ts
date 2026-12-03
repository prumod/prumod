// The discovery feature's public entry, framework-free: the listing, the radius rule and the text
// of its table. The Drizzle repository is in discovery.server.ts.
import type { ActionContext, ActionEntry } from "../../shared/actions/actions.js";
import type { SearchArea } from "./domain/searchArea.js";
import type { ListLotesUseCase } from "./useCases/listLotes/listLotes.useCase.js";
import {
  presentListingSummary,
  presentSearchLotesStep,
} from "./useCases/searchLotes/listingSummary.presenter.js";
import {
  searchLotesInputSchema,
  toDiscoverySearch,
  type SearchLotesInput,
} from "./useCases/searchLotes/searchLotes.schema.js";

export type { BoundingBox } from "./domain/boundingBox.js";

export type { CandidateLote, LotePlaceKind } from "./domain/candidateLote.js";

export { Distance } from "./domain/distance.valueObject.js";

export { defaultSearch, filterEstados, normaliseEstados, sorts } from "./domain/discoverySearch.js";

export { discoverySearchSchema } from "./useCases/listLotes/discoverySearch.schema.functions.js";

export type { DateRange, DiscoverySearch, FilterEstado, Sort } from "./domain/discoverySearch.js";

export { DiscoveryView } from "./domain/discoveryView.valueObject.js";

export type { FiltersPatch } from "./domain/discoveryView.valueObject.js";

export type { Estado } from "./domain/estado.js";

export { lisbonDate, lisbonDateTime } from "./domain/lisbon.js";

export type {
  ConcursoGroup,
  ListedLote,
  LoteList,
  LoteWarning,
  RecolhaDate,
} from "./domain/loteList.js";

export type { LoteTable } from "./domain/loteList.presenter.js";

export { formatCount, formatEuros, presentLoteList } from "./domain/loteList.presenter.js";

export { RadiusFilter } from "./domain/radius.filter.js";

export type { SearchArea } from "./domain/searchArea.js";

export { InMemoryLoteRepository } from "./infra/lote.repository.fake.js";

export { InMemoryRecolhaRepository } from "./infra/recolha.repository.fake.js";

export type { RecolhaRepository, RecolhaRow } from "./useCases/listLotes/recolha.repository.js";

export type { ListLotesContext } from "./useCases/listLotes/listLotes.useCase.js";

export { ListLotesUseCase } from "./useCases/listLotes/listLotes.useCase.js";

export type { LoteRepository, Narrowing } from "./useCases/listLotes/lote.repository.js";

export type { SearchProfile, SearchProfileView } from "./domain/searchProfile.js";

export { presentSearchProfile } from "./domain/searchProfile.js";

export { presentListingSummary, presentSearchLotesStep, searchLotesInputSchema };

export type { SearchLotesInput };

/** Registers the discovery module's read actions for the shared ActionCatalogue. */
export function discoveryActions<TCompany extends SearchArea = SearchArea>(
  listLotes: ListLotesUseCase,
): readonly ActionEntry<ActionContext<TCompany>, unknown>[] {
  const entry: ActionEntry<ActionContext<TCompany>, SearchLotesInput> = {
    name: "searchLotes",
    kind: "read",
    description:
      "Pesquisa concursos e lotes dentro do raio da empresa com filtros de distância, data de publicação, prazo de entrega, estado e ordenação, sem alterar a página.",
    inputSchema: searchLotesInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      const list = await listLotes.execute(
        { company: context.company, now: context.now },
        toDiscoverySearch(input),
      );

      const presented = presentSearchLotesStep(input, list, context.company.radius.km);

      return {
        step: {
          action: "searchLotes",
          input,
          outcome: presented.outcome,
          effect: presented.effect,
        },
        result: presentListingSummary(list, context.company.radius.km, input.distanceKm),
      };
    },
  };

  // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
  return [entry as ActionEntry<ActionContext<TCompany>, unknown>];
}
