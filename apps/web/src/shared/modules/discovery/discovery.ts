// The discovery feature's public entry, framework-free: the listing, the radius rule and the text
// of its table. The Drizzle repository is in discovery.server.ts.
import type { PlaceCatalogue } from "@prumod/shared/places";
import type { ActionContext, ActionEntry, Step } from "../../actions/actions.js";
import type { SearchArea } from "./domain/searchArea.js";
import { PlaceNameIndex } from "./domain/placeName.js";
import { placeTreeOf } from "./domain/placeTree.js";
import { RadiusFilter } from "./domain/RadiusFilter.js";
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

export { Distance } from "./domain/Distance.value.js";

export {
  defaultSearch,
  filterEstados,
  maxPlaceIds,
  normaliseEstados,
  normalisePlaceIds,
  sorts,
} from "./domain/discoverySearch.js";

export {
  containsPlace,
  isPlaceChecked,
  pathTo,
  prunePlaces,
  togglePlace,
} from "./domain/placeSelection.js";

export { leafCountOf, placeLabelOf } from "./domain/placeTree.js";

export { discoverySearchSchema } from "./useCases/listLotes/discoverySearch.schema.controller.js";

export type { DateRange, DiscoverySearch, FilterEstado, Sort } from "./domain/discoverySearch.js";

export { DiscoveryView } from "./domain/DiscoveryView.value.js";

export type { FiltersPatch } from "./domain/DiscoveryView.value.js";

export type { Estado } from "./domain/estado.js";

export { lisbonDate, lisbonDateTime } from "./domain/lisbon.js";

export type {
  ConcursoGroup,
  ListedLote,
  LoteList,
  LoteWarning,
  RecolhaDate,
  PlaceNode,
} from "./domain/loteList.js";

export type { LoteTable, RecolhaNotice } from "./domain/loteList.presenter.js";

export { formatCount, formatEuros, presentLoteList } from "./domain/loteList.presenter.js";

export { RadiusFilter } from "./domain/RadiusFilter.js";

export type { SearchArea } from "./domain/searchArea.js";

export { InMemoryLoteRepository } from "./repos/lote/InMemoryLoteRepository.js";

export { InMemoryRecolhaRepository } from "./repos/recolha/InMemoryRecolhaRepository.js";

export type { RecolhaRepository, RecolhaRow } from "./repos/recolha/recolha.repository.js";

export type { ListLotesContext } from "./useCases/listLotes/listLotes.useCase.js";

export { ListLotesUseCase } from "./useCases/listLotes/listLotes.useCase.js";

export type { ConcursoFind, LoteRepository, Narrowing } from "./repos/lote/lote.repository.js";

export type {
  AnuncioRecord,
  ConcursoDetail,
  ConcursoLote,
  ConcursoOutcome,
  ConcursoRecord,
} from "./domain/concurso.js";

export { presentConcurso, presentConcursoRefusal } from "./domain/concurso.presenter.js";

export type { ConcursoPanel } from "./domain/concurso.presenter.js";

export { GetConcursoUseCase } from "./useCases/getConcurso/getConcurso.useCase.js";

export type { SearchProfile, SearchProfileView } from "./domain/searchProfile.js";

export { presentSearchProfile } from "./domain/searchProfile.js";

export { presentListingSummary, presentSearchLotesStep, searchLotesInputSchema };

export type { SearchLotesInput };

type PlaceRefusal = { reason: "invalidInput" | "outsideRadius" | "ambiguous"; effect: string };

/**
 * The place ids that the assistant's place names or codes stand for, inside the radius, or the
 * refusal of the first one it cannot use.
 */
function resolvePlaces(
  names: readonly string[],
  places: PlaceCatalogue,
  company: SearchArea,
): { placeIds: string[] } | { refusal: PlaceRefusal } {
  if (names.length === 0) return { placeIds: [] };

  const index = new PlaceNameIndex(
    placeTreeOf(places, new RadiusFilter(company, places), new Map()),
    places,
  );

  const placeIds: string[] = [];

  for (const name of names) {
    const resolution = index.resolve(name);

    switch (resolution.kind) {
      case "found":
        placeIds.push(resolution.id);
        break;
      case "ambiguous": {
        const candidates = resolution.candidates
          .map((candidate) => `${candidate.label} (código ${candidate.id})`)
          .join("; ");

        return {
          refusal: {
            reason: "ambiguous",
            effect: `O local «${name}» é ambíguo; pode ser: ${candidates}.`,
          },
        };
      }

      case "outsideRadius":
        return { refusal: { reason: "outsideRadius", effect: `Local fora do raio: ${name}.` } };
      case "unknown":
        return { refusal: { reason: "invalidInput", effect: `Local desconhecido: ${name}.` } };
    }
  }

  return { placeIds };
}

/** Registers the discovery module's read actions for the shared ActionCatalogue. */
export function discoveryActions<TCompany extends SearchArea = SearchArea>(
  listLotes: ListLotesUseCase,
  places: PlaceCatalogue,
): readonly ActionEntry<ActionContext<TCompany>, unknown>[] {
  const entry: ActionEntry<ActionContext<TCompany>, SearchLotesInput> = {
    name: "searchLotes",
    kind: "read",
    description:
      "Pesquisa concursos e lotes dentro do raio da empresa com filtros de distância, data de publicação, prazo de entrega, estado, locais e ordenação, sem alterar a página.",
    inputSchema: searchLotesInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      const resolved = resolvePlaces(input.places ?? [], places, context.company);

      if ("refusal" in resolved) {
        const { refusal } = resolved;

        const step: Step = {
          action: "searchLotes",
          input,
          outcome: "refused",
          reason: refusal.reason,
          effect: refusal.effect,
        };

        return {
          step,
          result: { outcome: "refused", reason: refusal.reason, effect: refusal.effect },
        };
      }

      const list = await listLotes.execute(
        { company: context.company, now: context.now },
        toDiscoverySearch(input, resolved.placeIds),
      );

      const presented = presentSearchLotesStep(input, list, context.company.radius);

      return {
        step: {
          action: "searchLotes",
          input,
          outcome: presented.outcome,
          effect: presented.effect,
        },
        result: presentListingSummary(list, context.company.radius, input.distanceKm),
      };
    },
  };

  // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
  return [entry as ActionEntry<ActionContext<TCompany>, unknown>];
}
