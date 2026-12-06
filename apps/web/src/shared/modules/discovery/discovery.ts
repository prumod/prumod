// The discovery feature's public entry, framework-free: the listing, the radius rule and the words
// of its lotes. The Drizzle repository is in discovery.server.ts.
import { POR_CLASSIFICAR, type CategoriaOfCpv } from "@prumod/shared/categorias";
import type { PlaceCatalogue } from "@prumod/shared/places";
import { Alvara } from "../company/company.js";
import type { ActionContext, ActionEntry, Step } from "../../actions/actions.js";
import type { CompanyArea, ListingCompany, SearchArea } from "./domain/searchArea.js";
import { resolveCategoria } from "./domain/categoriaName.js";
import { resolveEntidade } from "./domain/entidadeName.js";
import type { EntidadeOption } from "./domain/loteList.js";
import { PlaceNameIndex } from "./domain/placeName.js";
import { placeTreeOf } from "./domain/placeTree.js";
import { RadiusFilter } from "./domain/RadiusFilter.js";
import type { DiscoveryView } from "./domain/DiscoveryView.value.js";
import {
  ChangeViewUseCase,
  type ViewActionContext,
} from "./useCases/changeView/changeView.useCase.js";
import {
  clearSelectionInputSchema,
  closeComparisonInputSchema,
  compareLotesInputSchema,
  selectLotesInputSchema,
  type ClearSelectionInputDto,
  type CloseComparisonInputDto,
  type CompareLotesInputDto,
  type SelectLotesInputDto,
} from "./useCases/changeView/changeView.schema.js";
import type { ListLotesUseCase } from "./useCases/listLotes/listLotes.useCase.js";
import {
  presentListingSummary,
  presentSearchLotesStep,
} from "./useCases/searchLotes/listingSummary.mapper.js";
import {
  searchLotesInputSchema,
  toDiscoverySearch,
  type SearchLotesInputDto,
} from "./useCases/searchLotes/searchLotes.schema.js";
import type { FindConcursoUseCase } from "./useCases/findConcurso/findConcurso.useCase.js";
import {
  presentCandidates,
  presentFindConcursoEffect,
} from "./useCases/findConcurso/findConcurso.mapper.js";
import {
  findConcursoInputSchema,
  type FindConcursoInputDto,
} from "./useCases/findConcurso/findConcurso.schema.js";
import type { GetConcursoUseCase } from "./useCases/getConcurso/getConcurso.useCase.js";
import {
  setLoteCategoriaInputSchema,
  type SetLoteCategoriaInputDto,
} from "./useCases/setLoteCategoria/setLoteCategoria.schema.js";
import type { SetLoteCategoriaUseCase } from "./useCases/setLoteCategoria/setLoteCategoria.useCase.js";
import { presentGetConcurso } from "./useCases/getConcurso/getConcurso.mapper.js";
import {
  getConcursoInputSchema,
  type GetConcursoInputDto,
} from "./useCases/getConcurso/getConcurso.schema.js";

export type { BoundingBox } from "./domain/boundingBox.js";

export type {
  CandidateLoteReadModel,
  LotePlaceKind,
  PublicLoteReadModel,
} from "./domain/candidateLote.readModel.js";

export { categoriaOfLote, cpvCategoriaOf } from "./domain/loteCategoria.js";

export type { CategoriaOrigin, LoteCategoria } from "./domain/loteCategoria.js";

export type { EntidadeReadModel } from "./domain/entidade.readModel.js";

export { Distance, InvalidDistance } from "./domain/Distance.value.js";

export {
  defaultSearch,
  filterCategorias,
  filterEstados,
  maxEntidadeIds,
  maxPlaceIds,
  normaliseCategorias,
  normaliseEntidadeIds,
  normaliseEstados,
  normalisePlaceIds,
  sorts,
} from "./domain/discoverySearch.js";

export { isValorInverted } from "./domain/ValorFilter.js";

export {
  containsPlace,
  isPlaceChecked,
  pathTo,
  prunePlaces,
  togglePlace,
} from "./domain/placeSelection.js";

export { placeIdSchema } from "./domain/placeId.schema.js";

export { leafCountOf, placeLabelIn, placeLabelOf } from "./domain/placeTree.js";

export { discoverySearchSchema } from "./useCases/listLotes/discoverySearch.schema.controller.js";

export type {
  DateRange,
  DiscoverySearch,
  FilterCategoria,
  FilterEstado,
  Sort,
  ValorRange,
} from "./domain/discoverySearch.js";

export { DiscoveryView } from "./domain/DiscoveryView.value.js";

export type { FiltersPatch, SelectionMode } from "./domain/DiscoveryView.value.js";

export { ChangeViewUseCase };

export type { ViewActionContext };

/** Context accepted by discovery catalogue entries: read actions ignore view, view actions read it. */
export type DiscoveryActionContext<TCompany extends CompanyArea = CompanyArea> =
  ActionContext<TCompany> & {
    readonly view?: DiscoveryView;
  };

export type { Estado } from "./domain/estado.js";

export { lisbonDate, lisbonDateTime } from "./domain/lisbon.js";

export type {
  ConcursoGroup,
  EntidadeOption,
  ListedLote,
  LoteList,
  LoteWarning,
  RecolhaDate,
  PlaceNode,
} from "./domain/loteList.js";

export {
  EMPTY,
  categoriaFilterLabel,
  categoriaName,
  distanceText,
  estadoLabels,
  formatCount,
  formatEuros,
  portugueseDate,
  prazoText,
  warningLabels,
} from "./domain/loteFormat.js";

export { RadiusFilter } from "./domain/RadiusFilter.js";

export {
  GetCitableConcursoUseCase,
  type CitableAnuncio,
  type CitableConcurso,
  type CitableConcursoOutcome,
  type CitableConcursoSummary,
  type CitableLote,
  type OutsideLote,
} from "./useCases/getCitableConcurso/getCitableConcurso.useCase.js";

export type {
  ConcursoSummaryReadModel,
  LoteSummaryReadModel,
} from "./domain/concursoSummary.readModel.js";

export type { CompanyArea, ListingCompany, SearchArea } from "./domain/searchArea.js";

export { InMemoryLoteRepositorySpy } from "./repos/lote/InMemoryLoteRepositorySpy.js";

export { InMemoryLoteCategoriaRepositorySpy } from "./repos/loteCategoria/InMemoryLoteCategoriaRepositorySpy.js";

export type {
  LoteCategoriaChoice,
  LoteCategoriaRepository,
} from "./repos/loteCategoria/loteCategoria.repository.js";

export {
  setLoteCategoriaInputSchema,
  type SetLoteCategoriaInputDto,
} from "./useCases/setLoteCategoria/setLoteCategoria.schema.js";

export {
  SetLoteCategoriaUseCase,
  type SetLoteCategoriaOutput,
} from "./useCases/setLoteCategoria/setLoteCategoria.useCase.js";

export { InMemoryRecolhaRepositorySpy } from "./repos/recolha/InMemoryRecolhaRepositorySpy.js";

export type { RecolhaReadModel } from "./domain/recolha.readModel.js";

export type { RecolhaRepository } from "./repos/recolha/recolha.repository.js";

export type { ListLotesContext } from "./useCases/listLotes/listLotes.useCase.js";

export { ListLotesUseCase } from "./useCases/listLotes/listLotes.useCase.js";

export type { LoteRepository, Narrowing } from "./repos/lote/lote.repository.js";

export type {
  AnuncioRecord,
  ConcursoDetail,
  ConcursoLote,
  ConcursoOutcome,
} from "./domain/concurso.js";

export type { ConcursoReadModel, ConcursoWithLotesReadModel } from "./domain/concurso.readModel.js";

export { GetConcursoUseCase } from "./useCases/getConcurso/getConcurso.useCase.js";

export { InvalidComparisonSize, LoteComparison } from "./domain/LoteComparison.value.js";

export { GetComparisonUseCase } from "./useCases/getComparison/getComparison.useCase.js";

export type {
  ComparedLote,
  ComparisonOutcome,
} from "./useCases/getComparison/getComparison.useCase.js";

export {
  comparisonLoteIdsSchema,
  getComparisonInputSchema,
} from "./useCases/getComparison/getComparison.schema.js";

export { FindConcursoUseCase } from "./useCases/findConcurso/findConcurso.useCase.js";

export {
  FindLotesUseCase,
  type FoundLote,
  type LotesFound,
} from "./useCases/findLotes/findLotes.useCase.js";

export type {
  ConcursoCandidates,
  InsideCandidate,
  OutsideCandidate,
} from "./domain/concursoCandidates.js";

export type { SearchProfile } from "./domain/searchProfile.js";

export { presentListingSummary, presentSearchLotesStep, searchLotesInputSchema };

export type { SearchLotesInputDto };

type FilterRefusal = { reason: "invalidInput" | "outsideRadius" | "ambiguous"; effect: string };

/**
 * The place ids that the assistant's place names or codes stand for, inside the radius, or the
 * refusal of the first one it cannot use.
 */
function resolvePlaces(
  names: readonly string[],
  places: PlaceCatalogue,
  company: SearchArea,
): { placeIds: string[] } | { refusal: FilterRefusal } {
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

/** A view action changes the view it is given; a caller that offers view actions must give one. */
function viewContextOf<TCompany extends CompanyArea>(
  context: DiscoveryActionContext<TCompany>,
): ViewActionContext<TCompany> {
  const { view } = context;

  if (view === undefined) throw new Error("A view action was called without the current view.");

  return { ...context, view };
}

function resolveCategorias(
  names: readonly string[],
  company: ListingCompany,
): { categorias: CategoriaOfCpv[] } | { refusal: FilterRefusal } {
  if (names.length === 0) return { categorias: [] };

  const offered: readonly CategoriaOfCpv[] = [
    ...(company.alvara === undefined ? [] : Alvara.categorias(company.alvara)),
    POR_CLASSIFICAR,
  ];

  const resolved: CategoriaOfCpv[] = [];

  for (const name of names) {
    const match = resolveCategoria(name, offered);

    if (match.kind === "found") {
      resolved.push(match.id);
    } else {
      return {
        refusal: {
          reason: "invalidInput",
          effect: `Categoria fora das opções oferecidas: ${name}. Opções oferecidas: ${match.offered.join("; ")}.`,
        },
      };
    }
  }

  return { categorias: resolved };
}

function resolveEntidades(
  names: readonly string[],
  offered: readonly EntidadeOption[],
): { entidadeIds: string[] } | { refusal: FilterRefusal } {
  if (names.length === 0) return { entidadeIds: [] };

  const entidadeIds: string[] = [];

  for (const name of names) {
    const match = resolveEntidade(name, offered);

    switch (match.kind) {
      case "found":
        entidadeIds.push(match.id);
        break;
      case "ambiguous": {
        const candidates = match.candidates.map((candidate) => candidate.designacao).join("; ");

        return {
          refusal: {
            reason: "ambiguous",
            effect: `A entidade adjudicante «${name}» é ambígua; pode ser: ${candidates}.`,
          },
        };
      }

      case "unknown": {
        const available =
          match.offered.length === 0
            ? "Não há entidades oferecidas com os filtros atuais."
            : `Entidades oferecidas: ${match.offered.map((option) => option.designacao).join("; ")}.`;

        return {
          refusal: {
            reason: "invalidInput",
            effect: `Entidade adjudicante fora das opções oferecidas: ${name}. ${available}`,
          },
        };
      }
    }
  }

  return { entidadeIds };
}

function refusalCallResult(input: SearchLotesInputDto, refusal: FilterRefusal) {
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

/** Registers the discovery module's read and view actions for the shared ActionCatalogue. */
export function discoveryActions<TCompany extends ListingCompany = ListingCompany>(
  listLotes: ListLotesUseCase,
  places: PlaceCatalogue,
  changeView: ChangeViewUseCase,
): readonly ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>[] {
  const searchEntry: ActionEntry<
    DiscoveryActionContext<TCompany>,
    SearchLotesInputDto,
    DiscoveryView
  > = {
    name: "searchLotes",
    kind: "read",
    description:
      "Pesquisa concursos e lotes dentro do raio da empresa com filtros de distância, data de publicação, prazo de entrega, estado, valor anunciado, entidade adjudicante, categoria, locais e ordenação, sem alterar a página.",
    inputSchema: searchLotesInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      const resolvedPlaces = resolvePlaces(input.places ?? [], places, context.company);

      if ("refusal" in resolvedPlaces) return refusalCallResult(input, resolvedPlaces.refusal);

      const resolvedCategorias = resolveCategorias(input.categorias ?? [], context.company);

      if ("refusal" in resolvedCategorias)
        return refusalCallResult(input, resolvedCategorias.refusal);

      const listingContext = { company: context.company, now: context.now };

      const baseList = await listLotes.execute(
        listingContext,
        toDiscoverySearch(input, {
          placeIds: resolvedPlaces.placeIds,
          categorias: resolvedCategorias.categorias,
        }),
      );

      let list = baseList;

      if (input.entidades !== undefined && input.entidades.length > 0) {
        const resolvedEntidades = resolveEntidades(input.entidades, baseList.entidadeOptions);

        if ("refusal" in resolvedEntidades)
          return refusalCallResult(input, resolvedEntidades.refusal);

        list = await listLotes.execute(
          listingContext,
          toDiscoverySearch(input, {
            placeIds: resolvedPlaces.placeIds,
            entidadeIds: resolvedEntidades.entidadeIds,
            categorias: resolvedCategorias.categorias,
          }),
        );
      }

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

  const compareLotesEntry: ActionEntry<
    DiscoveryActionContext<TCompany>,
    CompareLotesInputDto,
    DiscoveryView
  > = {
    name: "compareLotes",
    kind: "view",
    description:
      "Compara de 2 a 4 lotes dentro do raio da empresa, lado a lado, abrindo a comparação e fechando a consulta. Recusa se o número de lotes não for de 2 a 4 ou se algum lote estiver fora do raio.",
    inputSchema: compareLotesInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      return changeView.execute(viewContextOf(context), { name: "compareLotes", input });
    },
  };

  const closeComparisonEntry: ActionEntry<
    DiscoveryActionContext<TCompany>,
    CloseComparisonInputDto,
    DiscoveryView
  > = {
    name: "closeComparison",
    kind: "view",
    description: "Fecha a comparação de lotes aberta.",
    inputSchema: closeComparisonInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      return changeView.execute(viewContextOf(context), { name: "closeComparison", input });
    },
  };

  const selectLotesEntry: ActionEntry<
    DiscoveryActionContext<TCompany>,
    SelectLotesInputDto,
    DiscoveryView
  > = {
    name: "selectLotes",
    kind: "view",
    description:
      "Altera a seleção de lotes listados na tabela em modo substituir (replace), acrescentar (add) ou retirar (remove). Recusa se algum lote não estiver listado.",
    inputSchema: selectLotesInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      return changeView.execute(viewContextOf(context), { name: "selectLotes", input });
    },
  };

  const clearSelectionEntry: ActionEntry<
    DiscoveryActionContext<TCompany>,
    ClearSelectionInputDto,
    DiscoveryView
  > = {
    name: "clearSelection",
    kind: "view",
    description: "Limpa a seleção de lotes (lotes) ou a seleção de locais (places).",
    inputSchema: clearSelectionInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      return changeView.execute(viewContextOf(context), { name: "clearSelection", input });
    },
  };

  return [
    // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
    searchEntry as ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>,
    // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
    selectLotesEntry as ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>,
    // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
    clearSelectionEntry as ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>,
    // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
    compareLotesEntry as ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>,
    // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
    closeComparisonEntry as ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>,
  ];
}

/**
 * Registers the two read actions on a single concurso: `getConcurso` reads one by id, `findConcurso`
 * finds concursos by name. The radius is their only limit (design «Action catalogue», radius guard).
 */
export function concursoActions<TCompany extends ListingCompany = ListingCompany>(
  getConcurso: GetConcursoUseCase,
  findConcurso: FindConcursoUseCase,
): readonly ActionEntry<ActionContext<TCompany>, unknown>[] {
  const get: ActionEntry<ActionContext<TCompany>, GetConcursoInputDto> = {
    name: "getConcurso",
    kind: "read",
    description:
      "Lê os dados de um concurso dentro do raio da empresa pelo seu identificador: entidade adjudicante, plataforma, prazo de entrega, estado e, em cada lote, a obra, a categoria, o valor, o prazo de execução e o local. Um concurso fora do raio é recusado sem os seus dados.",
    inputSchema: getConcursoInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      const presented = presentGetConcurso(await getConcurso.execute(context, input.concursoId));

      const step: Step = {
        action: "getConcurso",
        input,
        outcome: presented.outcome,
        effect: presented.effect,
      };

      return {
        step: presented.reason === undefined ? step : { ...step, reason: presented.reason },
        result: presented.result,
      };
    },
  };

  const find: ActionEntry<ActionContext<TCompany>, FindConcursoInputDto> = {
    name: "findConcurso",
    kind: "read",
    description:
      "Procura concursos pelo nome. Devolve os candidatos dentro do raio da empresa (identificador, título, distância e se estão na listagem) e, fora do raio, só o título, a distância e o raio. Um nome que corresponde a vários concursos devolve todos: pergunte à pessoa qual quer.",
    inputSchema: findConcursoInputSchema,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      const found = await findConcurso.execute(context, input.name);

      return {
        step: {
          action: "findConcurso",
          input,
          outcome: "applied",
          effect: presentFindConcursoEffect(input, found),
        },
        result: presentCandidates(found),
      };
    },
  };

  // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
  return [
    get as ActionEntry<ActionContext<TCompany>, unknown>,
    find as ActionEntry<ActionContext<TCompany>, unknown>,
  ];
}

/**
 * Registers `setLoteCategoria`, the data action that gives a lote the company's own categoria or
 * removes it («Repor categoria do CPV»). The person's form and the assistant share its use case.
 */
export function loteCategoriaActions<TCompany extends CompanyArea = CompanyArea>(
  setLoteCategoria: SetLoteCategoriaUseCase,
): readonly ActionEntry<ActionContext<TCompany>, unknown>[] {
  const entry: ActionEntry<ActionContext<TCompany>, SetLoteCategoriaInputDto> = {
    name: "setLoteCategoria",
    kind: "data",
    description:
      "Define a categoria do anexo I de um lote dentro do raio da empresa (categoria manual da empresa) ou, com categoria nula, repõe a categoria do CPV. Recusa um lote fora do raio.",
    inputSchema: setLoteCategoriaInputSchema,
    async execute(context, input) {
      const { step } = await setLoteCategoria.execute(context, input);

      return step;
    },
    preview: (context, input) => setLoteCategoria.preview(context, input),
  };

  // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute.
  return [entry as ActionEntry<ActionContext<TCompany>, unknown>];
}
