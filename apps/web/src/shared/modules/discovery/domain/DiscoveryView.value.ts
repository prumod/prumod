import { ok, Value } from "@prumod/shared/model";
import {
  defaultSearch,
  normaliseCategorias,
  normaliseEntidadeIds,
  normaliseEstados,
  normalisePlaceIds,
} from "./discoverySearch.js";
import type {
  DateRange,
  DiscoverySearch,
  FilterCategoria,
  FilterEstado,
  Sort,
  ValorRange,
} from "./discoverySearch.js";
import type { ConcursoOutcome } from "./concurso.js";

/** What a change to the filters says: only the filters it names change. */
export type FiltersPatch = {
  readonly distanceKm?: number;
  readonly publicationDate?: DateRange;
  readonly deadline?: DateRange;
  readonly estado?: readonly FilterEstado[];
  readonly valor?: ValorRange;
  readonly entidadeIds?: readonly string[];
  readonly categorias?: readonly FilterCategoria[];
};

/**
 * What the person sees of the discovery: the filters, the sort and the concurso in the consulta,
 * which the URL keeps. Each change returns a new view.
 */
export type DiscoveryView = Value<"DiscoveryView", null, { search: DiscoverySearch }>;

export const DiscoveryView = {
  make: Value.make<DiscoveryView>()((search: DiscoverySearch) => ok({ value: null, search })),

  initial(): DiscoveryView {
    return DiscoveryView.make(defaultSearch);
  },

  /** The search the listing depends on: the open consulta does not change which lotes are listed. */
  listing(view: DiscoveryView): DiscoverySearch {
    const { consultaId: _open, ...filters } = view.search;

    return filters;
  },

  /** A distance at or above the radius is no filter, because the search never goes past it. */
  withFilters(view: DiscoveryView, patch: FiltersPatch, radius: number): DiscoveryView {
    const { distanceKm: current, ...others } = view.search;

    const search: DiscoverySearch = {
      ...others,
      publicationDate: patch.publicationDate ?? others.publicationDate,
      deadline: patch.deadline ?? others.deadline,
      estado: normaliseEstados(patch.estado ?? others.estado),
      valor: patch.valor ?? others.valor,
      entidadeIds: normaliseEntidadeIds(patch.entidadeIds ?? others.entidadeIds),
      categorias: normaliseCategorias(patch.categorias ?? others.categorias),
    };

    const asked = "distanceKm" in patch ? patch.distanceKm : current;

    return DiscoveryView.make(
      asked === undefined || asked >= radius
        ? search
        : { ...search, distanceKm: Math.max(1, asked) },
    );
  },

  /** Back to the defaults of the filters; the sort and the open consulta stay (PRD stories 19, 23). */
  clearFilters(view: DiscoveryView): DiscoveryView {
    const { consultaId } = view.search;
    const cleared: DiscoverySearch = { ...defaultSearch, sort: view.search.sort };

    return DiscoveryView.make(consultaId === undefined ? cleared : { ...cleared, consultaId });
  },

  withSort(view: DiscoveryView, sort: Sort): DiscoveryView {
    return DiscoveryView.make({ ...view.search, sort });
  },

  /** The chosen places become the place filter, replacing the one before; none removes it. */
  filterByPlaces(view: DiscoveryView, placeIds: readonly string[]): DiscoveryView {
    return DiscoveryView.make({ ...view.search, placeIds: normalisePlaceIds(placeIds) });
  },

  openConcurso(view: DiscoveryView, concursoId: string): DiscoveryView {
    return DiscoveryView.make({ ...view.search, consultaId: concursoId });
  },

  closeConcurso(view: DiscoveryView): DiscoveryView {
    const { consultaId: _closed, ...others } = view.search;

    return DiscoveryView.make(others);
  },

  /** A concurso that does not open, from the server, drops out of the view (design «Stale ids»). */
  withConsultaOutcome(view: DiscoveryView, outcome: ConcursoOutcome): DiscoveryView {
    return outcome.outcome === "refused" ? DiscoveryView.closeConcurso(view) : view;
  },

  /**
   * How the browser records this view after `previous`: a change of the open concurso pushes an
   * entry, so Back closes it; filters, the sort and «Limpar filtros» replace the entry.
   */
  historyModeFor(view: DiscoveryView, previous: DiscoveryView): "push" | "replace" {
    return view.search.consultaId === previous.search.consultaId ? "replace" : "push";
  },
};
