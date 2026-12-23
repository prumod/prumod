// The discovery feature's public entry, framework-free: the listing, the radius rule and the words
// of its lotes. The Drizzle repository is in discovery.server.ts.
import type { PlaceCatalogue } from "@prumod/shared/places";
import type { ActionContext, ActionEntry, Step } from "../../actions/actions.js";
import type { z } from "zod";
import type { CompanyArea, ListingCompany } from "./domain/searchArea.js";
import { DiscoveryView } from "./domain/DiscoveryView.value.js";
import {
  filterNameRefusal,
  resolveCategorias,
  resolveEntidades,
  resolvePlaces,
  type FilterNameException,
} from "./useCases/filterNames.js";
import {
  ChangeViewUseCase,
  refusedViewOutput,
  type ChangeViewOutput,
  type ViewActionContext,
} from "./useCases/changeView/changeView.useCase.js";
import {
  clearFiltersInputSchema,
  clearSelectionInputSchema,
  closeComparisonInputSchema,
  closeConcursoInputSchema,
  compareLotesInputSchema,
  filterByPlacesInputSchema,
  openConcursoInputSchema,
  openScreenInputSchema,
  selectLotesInputSchema,
  setFiltersInputSchema,
  setSortInputSchema,
  type ClearSelectionInputDto,
  type CloseComparisonInputDto,
  type CompareLotesInputDto,
  type SelectLotesInputDto,
  type ViewAction,
} from "./useCases/changeView/changeView.schema.js";
import type { ListLotesUseCase } from "./useCases/listLotes/listLotes.useCase.js";
import { presentListingSummary, presentSearchLotesStep } from "./useCases/listingSummary.mapper.js";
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
import {
  setLoteCategoriaRefusalStep,
  type SetLoteCategoriaUseCase,
} from "./useCases/setLoteCategoria/setLoteCategoria.useCase.js";
import { presentGetConcurso } from "./useCases/concursoSummary.mapper.js";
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

export { Distance, EARTH_RADIUS_KM, InvalidDistance } from "./domain/Distance.value.js";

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

export {
  discoverySearchSchema,
  discoveryViewSchema,
  viewDtoOf,
} from "./useCases/listLotes/discoverySearch.schema.controller.js";

export type { DiscoveryViewDto } from "./useCases/listLotes/discoverySearch.schema.controller.js";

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

export {
  openScreenInputSchema,
  screens,
  type Screen,
} from "./useCases/changeView/changeView.schema.js";

/** Context accepted by discovery catalogue entries: read actions ignore view, view actions read it. */
export type DiscoveryActionContext<TCompany extends CompanyArea = CompanyArea> =
  ActionContext<TCompany> & {
    readonly view?: DiscoveryView;
  };

export type { Estado } from "./domain/estado.js";

export { lisbonDate, lisbonDateTime } from "@prumod/shared/lisbon";

export type {
  ConcursoGroup,
  EntidadeOption,
  ListedLote,
  LoteList,
  LoteWarning,
  PlaceMarker,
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
  plural,
  portugueseDate,
  prazoText,
  warningLabels,
} from "./domain/loteFormat.js";

export { RadiusFilter } from "./domain/RadiusFilter.js";

export {
  GetCitableConcursoUseCase,
  type CitableAnuncio,
  type CitableConcurso,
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
  setLoteCategoriaRefusalStep,
  type SetLoteCategoriaOutput,
} from "./useCases/setLoteCategoria/setLoteCategoria.useCase.js";

export { InMemoryRecolhaRepositorySpy } from "./repos/recolha/InMemoryRecolhaRepositorySpy.js";

export type { RecolhaReadModel } from "./domain/recolha.readModel.js";

export type { RecolhaRepository } from "./repos/recolha/recolha.repository.js";

export type { ListLotesContext } from "./useCases/listLotes/listLotes.useCase.js";

export { ListLotesUseCase } from "./useCases/listLotes/listLotes.useCase.js";

export type { LoteRepository, Narrowing } from "./repos/lote/lote.repository.js";

export type { NearestConcursos } from "./domain/titleSearch.js";

export type { TitleMatchesReadModel } from "./domain/titleMatches.readModel.js";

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

export {
  FindConcursoUseCase,
  MAX_CANDIDATES,
  MAX_LOTES_PER_CONCURSO,
} from "./useCases/findConcurso/findConcurso.useCase.js";

export { nameWords } from "./domain/concursoName.js";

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

/** A view action changes the view it is given; a caller that offers view actions must give one. */
function viewContextOf<TCompany extends CompanyArea>(
  context: DiscoveryActionContext<TCompany>,
): ViewActionContext<TCompany> {
  const { view } = context;

  if (view === undefined) throw new Error("A view action was called without the current view.");

  return { ...context, view };
}

/**
 * Runs a view action: an applied call gives its output; a refusal gives the step and result the
 * person and the model read.
 */
async function callView<TCompany extends CompanyArea>(
  changeView: ChangeViewUseCase,
  context: DiscoveryActionContext<TCompany>,
  action: ViewAction,
): Promise<ChangeViewOutput> {
  const viewContext = viewContextOf(context);
  const result = await changeView.execute(viewContext, action);

  return result.match({
    ok: (output) => output,
    err: (exception) => refusedViewOutput(viewContext.view, action, exception),
  });
}

/**
 * One catalogue entry of a view action that runs through `ChangeViewUseCase`: it keeps its own
 * name, description and Zod input, and tags the input with its name (design «View actions: one use case»).
 */
function viewEntry<TCompany extends ListingCompany, TInput>(
  changeView: ChangeViewUseCase,
  spec: {
    readonly name: string;
    readonly description: string;
    readonly inputSchema: z.ZodType<TInput>;
    readonly queries: (input: TInput) => number;
    readonly action: (input: TInput) => ViewAction;
  },
): ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView> {
  const entry: ActionEntry<DiscoveryActionContext<TCompany>, TInput, DiscoveryView> = {
    name: spec.name,
    kind: "view",
    description: spec.description,
    inputSchema: spec.inputSchema,
    queries: spec.queries,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      return callView(changeView, context, spec.action(input));
    },
  };

  // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute or call.
  return entry as ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>;
}

function refusalCallResult(input: SearchLotesInputDto, exception: FilterNameException) {
  const { reason, effect } = filterNameRefusal(exception);
  const step: Step = { action: "searchLotes", input, outcome: "refused", reason, effect };

  return { step, result: { outcome: "refused", reason, effect } };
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

      if (!resolvedPlaces.isOk) return refusalCallResult(input, resolvedPlaces.error);

      const resolvedCategorias = resolveCategorias(input.categorias ?? [], context.company);

      if (!resolvedCategorias.isOk) return refusalCallResult(input, resolvedCategorias.error);

      const listingContext = { company: context.company, now: context.now };

      const baseList = (
        await listLotes.execute(
          listingContext,
          toDiscoverySearch(input, {
            placeIds: resolvedPlaces.value,
            categorias: resolvedCategorias.value,
          }),
        )
      ).match({ ok: (value) => value, err: (error: never) => error });

      let list = baseList;

      if (input.entidades !== undefined && input.entidades.length > 0) {
        const resolvedEntidades = resolveEntidades(input.entidades, baseList.entidadeOptions);

        if (!resolvedEntidades.isOk) return refusalCallResult(input, resolvedEntidades.error);

        list = (
          await listLotes.execute(
            listingContext,
            toDiscoverySearch(input, {
              placeIds: resolvedPlaces.value,
              entidadeIds: resolvedEntidades.value,
              categorias: resolvedCategorias.value,
            }),
          )
        ).match({ ok: (value) => value, err: (error: never) => error });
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
      return callView(changeView, context, { name: "compareLotes", input });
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
    queries: () => 0,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      return callView(changeView, context, { name: "closeComparison", input });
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
    queries: () => 3,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      return callView(changeView, context, { name: "selectLotes", input });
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
    queries: () => 0,
    async execute(context, input) {
      const { step } = await this.call!(context, input);

      return step;
    },
    async call(context, input) {
      return callView(changeView, context, { name: "clearSelection", input });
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
    viewEntry<TCompany, z.infer<typeof setFiltersInputSchema>>(changeView, {
      name: "setFilters",
      description:
        "Altera os filtros da tabela, como a pessoa os altera: só os filtros indicados mudam. Aceita distanceKm (limitado ao raio da empresa), publicationDate e deadline (intervalos AAAA-MM-DD), estado, valor (min e max em euros inteiros sem IVA), entidades (nomes de entidades adjudicantes entre as oferecidas) e categorias (nomes ou números das categorias do alvará, ou 'Por classificar'). Um nome ambíguo ou fora das opções oferecidas é recusado. Alterar um filtro fecha a comparação e retira da seleção os lotes que deixam de estar listados.",
      inputSchema: setFiltersInputSchema,
      // A chosen entidade name reads the entidades on offer first: one listing more.
      queries: (input) => (input.entidades === undefined || input.entidades.length === 0 ? 3 : 6),
      action: (input) => ({ name: "setFilters", input }),
    }),
    viewEntry<TCompany, z.infer<typeof clearFiltersInputSchema>>(changeView, {
      name: "clearFilters",
      description:
        "Limpa os filtros da tabela e volta ao estado «Aberto»; a ordem e o concurso em consulta mantêm-se.",
      inputSchema: clearFiltersInputSchema,
      queries: () => 1,
      action: (input) => ({ name: "clearFilters", input }),
    }),
    viewEntry<TCompany, z.infer<typeof filterByPlacesInputSchema>>(changeView, {
      name: "filterByPlaces",
      description:
        "Substitui o filtro de locais pelos locais indicados, dentro do raio da empresa: o nome do distrito, concelho ou freguesia ('Pombal', 'concelho de Pombal', 'Todo o concelho de Pombal', 'Todo o país') ou o seu código CAOP; uma lista vazia retira o filtro. Um nome que serve a vários locais é recusado com os locais possíveis; um local desconhecido ou fora do raio é recusado.",
      inputSchema: filterByPlacesInputSchema,
      queries: () => 3,
      action: (input) => ({ name: "filterByPlaces", input }),
    }),
    viewEntry<TCompany, z.infer<typeof setSortInputSchema>>(changeView, {
      name: "setSort",
      description:
        "Ordena a tabela por data de publicação (publicationDate, mais recente primeiro) ou por prazo de entrega (deadline, mais próximo primeiro, com os prazos não indicados no fim).",
      inputSchema: setSortInputSchema,
      queries: () => 3,
      action: (input) => ({ name: "setSort", input }),
    }),
    viewEntry<TCompany, z.infer<typeof openConcursoInputSchema>>(changeView, {
      name: "openConcurso",
      description:
        "Abre na consulta o concurso com o identificador indicado (obtido de findConcurso ou de uma pesquisa), mesmo que os filtros atuais não o listem; a tabela não muda. Um concurso fora do raio da empresa é recusado.",
      inputSchema: openConcursoInputSchema,
      queries: () => 4,
      action: (input) => ({ name: "openConcurso", input }),
    }),
    viewEntry<TCompany, z.infer<typeof closeConcursoInputSchema>>(changeView, {
      name: "closeConcurso",
      description: "Fecha o concurso em consulta.",
      inputSchema: closeConcursoInputSchema,
      queries: () => 0,
      action: (input) => ({ name: "closeConcurso", input }),
    }),
    viewEntry<TCompany, z.infer<typeof openScreenInputSchema>>(changeView, {
      name: "openScreen",
      description:
        "Abre um ecrã: 'descoberta' (a tabela de concursos) ou 'empresa' (o perfil da empresa).",
      inputSchema: openScreenInputSchema,
      queries: () => 0,
      action: (input) => ({ name: "openScreen", input }),
    }),
  ];
}

/**
 * Registers the two read actions on a single concurso: `getConcurso` reads one by id, `findConcurso`
 * finds concursos by name. The radius is their only limit (design «Action catalogue», radius guard).
 */
export function concursoActions<TCompany extends ListingCompany = ListingCompany>(
  getConcurso: GetConcursoUseCase,
  findConcurso: FindConcursoUseCase,
): readonly ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>[] {
  const get: ActionEntry<DiscoveryActionContext<TCompany>, GetConcursoInputDto, DiscoveryView> = {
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

  const find: ActionEntry<DiscoveryActionContext<TCompany>, FindConcursoInputDto, DiscoveryView> = {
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
      // «Listado» is read against the view the person sees, when the caller has one.
      const found = (
        await findConcurso.execute(
          context,
          input.name,
          context.view === undefined ? undefined : DiscoveryView.listing(context.view),
        )
      ).match({ ok: (value) => value, err: (error: never) => error });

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
    get as ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>,
    find as ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>,
  ];
}

/**
 * Registers `setLoteCategoria`, the data action that gives a lote the company's own categoria or
 * removes it («Repor categoria do CPV»). The person's form and the assistant share its use case.
 */
export function loteCategoriaActions<TCompany extends CompanyArea = CompanyArea>(
  setLoteCategoria: SetLoteCategoriaUseCase,
): readonly ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>[] {
  const entry: ActionEntry<
    DiscoveryActionContext<TCompany>,
    SetLoteCategoriaInputDto,
    DiscoveryView
  > = {
    name: "setLoteCategoria",
    kind: "data",
    description:
      "Define a categoria do anexo I de um lote dentro do raio da empresa (categoria manual da empresa) ou, com categoria nula, repõe a categoria do CPV. Recusa um lote fora do raio.",
    inputSchema: setLoteCategoriaInputSchema,
    async execute(context, input) {
      const result = await setLoteCategoria.execute(context, input);

      return result.match({
        ok: ({ step }) => step,
        err: (exception) => setLoteCategoriaRefusalStep(input, exception),
      });
    },
    preview: (context, input) => setLoteCategoria.preview(context, input),
    prepare: (context, input) => setLoteCategoria.prepare(context, input),
  };

  // SAFETY: ActionCatalogue validates raw input with entry.inputSchema before invoking execute.
  return [entry as ActionEntry<DiscoveryActionContext<TCompany>, unknown, DiscoveryView>];
}

export { concursoFacts } from "./domain/concursoFacts.js";
