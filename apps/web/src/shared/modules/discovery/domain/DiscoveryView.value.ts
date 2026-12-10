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
import type { PlaceNode } from "./loteList.js";
import { prunePlaces } from "./placeSelection.js";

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

/** How an assistant or page action updates a selection (design «Action catalogue»). */
export type SelectionMode = "replace" | "add" | "remove";

/** Which independent selection to clear (PRD rule 3). */
type SelectionTarget = "lotes" | "places";

/**
 * What the person has selected in memory: lotes and places are independent selections (PRD rule 3)
 * and are lost on reload (PRD story 27).
 */
export type DiscoverySelection = {
  readonly loteIds: readonly string[];
  readonly placeIds: readonly string[];
};

const emptySelection: DiscoverySelection = {
  loteIds: [],
  placeIds: [],
};

type ListingSearch = Omit<DiscoverySearch, "consultaId" | "comparisonLoteIds">;

const sameDates = (one: DateRange, other: DateRange) =>
  one.from === other.from && one.to === other.to;

const sameIds = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((id, index) => id === other[index]);

/** One comparison per field of the listing's search, so a new filter cannot be left out. */
type ListingFieldComparisons = {
  readonly [K in keyof Required<ListingSearch>]: (
    one: ListingSearch[K],
    other: ListingSearch[K],
  ) => boolean;
};

const sameListingField: ListingFieldComparisons = {
  distanceKm: (one, other) => one === other,
  publicationDate: sameDates,
  deadline: sameDates,
  estado: sameIds,
  valor: (one, other) => one.min === other.min && one.max === other.max,
  entidadeIds: sameIds,
  categorias: sameIds,
  placeIds: sameIds,
  sort: (one, other) => one === other,
};

function normaliseIds(ids: readonly string[]): readonly string[] {
  return [...new Set(ids)];
}

function applySelectionMode(
  current: readonly string[],
  ids: readonly string[],
  mode: SelectionMode,
): readonly string[] {
  const unique = normaliseIds(ids);

  switch (mode) {
    case "replace":
      return unique;
    case "add":
      return normaliseIds([...current, ...unique]);
    case "remove": {
      const removed = new Set(unique);

      return current.filter((id) => !removed.has(id));
    }
  }
}

/** One change of the browser's address: the search to show, and whether it replaces the current entry. */
export type HistoryStep = { readonly search: DiscoverySearch; readonly replace: boolean };

/**
 * What the person sees of the discovery: the search (URL) and the selection (memory).
 * Each change returns a new view.
 */
export type DiscoveryView = Value<
  "DiscoveryView",
  null,
  { search: DiscoverySearch; selection: DiscoverySelection }
>;

const buildView = Value.make<DiscoveryView>()(
  (input: { readonly search: DiscoverySearch; readonly selection: DiscoverySelection }) =>
    ok({
      value: null,
      search: input.search,
      selection: {
        loteIds: normaliseIds(input.selection.loteIds),
        placeIds: normaliseIds(input.selection.placeIds),
      },
    }),
);

export const DiscoveryView = {
  make: Value.make<DiscoveryView>()((search: DiscoverySearch) =>
    ok({ value: null, search, selection: emptySelection }),
  ),

  /** A view whose search and selection are given, as the browser sends it or the server answers it. */
  of(search: DiscoverySearch, selection: DiscoverySelection): DiscoveryView {
    return buildView({ search, selection });
  },

  initial(): DiscoveryView {
    return DiscoveryView.make(defaultSearch);
  },

  /** The search the listing depends on: the open consulta and comparison do not change which lotes are listed. */
  listing(view: DiscoveryView): ListingSearch {
    const { consultaId: _open, comparisonLoteIds: _compared, ...filters } = view.search;

    return filters;
  },

  /** Whether two views list the same lotes: their filters and sort are equal. */
  sameListing(view: DiscoveryView, other: DiscoveryView): boolean {
    const one = DiscoveryView.listing(view);
    const two = DiscoveryView.listing(other);

    return (
      sameListingField.distanceKm(one.distanceKm, two.distanceKm) &&
      sameListingField.publicationDate(one.publicationDate, two.publicationDate) &&
      sameListingField.deadline(one.deadline, two.deadline) &&
      sameListingField.estado(one.estado, two.estado) &&
      sameListingField.valor(one.valor, two.valor) &&
      sameListingField.entidadeIds(one.entidadeIds, two.entidadeIds) &&
      sameListingField.categorias(one.categorias, two.categorias) &&
      sameListingField.placeIds(one.placeIds, two.placeIds) &&
      sameListingField.sort(one.sort, two.sort)
    );
  },

  /** Whether two views are the same to the person: the same search, and the same selections. */
  same(view: DiscoveryView, other: DiscoveryView): boolean {
    return (
      DiscoveryView.sameListing(view, other) &&
      view.search.consultaId === other.search.consultaId &&
      sameIds(view.search.comparisonLoteIds ?? [], other.search.comparisonLoteIds ?? []) &&
      sameIds(view.selection.loteIds, other.selection.loteIds) &&
      sameIds(view.selection.placeIds, other.selection.placeIds)
    );
  },

  /**
   * A distance at or above the radius is no filter, because the search never goes past it. A
   * change of filters closes the comparison (PRD rule 7).
   */
  withFilters(view: DiscoveryView, patch: FiltersPatch, radius: number): DiscoveryView {
    const { distanceKm: current, comparisonLoteIds: _closed, ...others } = view.search;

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

    return buildView({
      search:
        asked === undefined || asked >= radius
          ? search
          : { ...search, distanceKm: Math.max(1, asked) },
      selection: view.selection,
    });
  },

  /** Back to the defaults of the filters; the sort and the open consulta stay (PRD stories 19, 23). */
  clearFilters(view: DiscoveryView): DiscoveryView {
    const { consultaId } = view.search;
    const cleared: DiscoverySearch = { ...defaultSearch, sort: view.search.sort };

    return buildView({
      search: consultaId === undefined ? cleared : { ...cleared, consultaId },
      selection: view.selection,
    });
  },

  withSort(view: DiscoveryView, sort: Sort): DiscoveryView {
    return buildView({ search: { ...view.search, sort }, selection: view.selection });
  },

  /**
   * The chosen places become the place filter, replacing the one before; empties the place
   * selection (PRD rule 2). A filter change closes the comparison (PRD rule 7).
   */
  filterByPlaces(view: DiscoveryView, placeIds: readonly string[]): DiscoveryView {
    const { comparisonLoteIds: _closed, ...others } = view.search;

    return buildView({
      search: { ...others, placeIds: normalisePlaceIds(placeIds) },
      selection: { ...view.selection, placeIds: [] },
    });
  },

  openConcurso(view: DiscoveryView, concursoId: string): DiscoveryView {
    return buildView({
      search: { ...view.search, consultaId: concursoId },
      selection: view.selection,
    });
  },

  closeConcurso(view: DiscoveryView): DiscoveryView {
    const { consultaId: _closed, ...others } = view.search;

    return buildView({ search: others, selection: view.selection });
  },

  /** Opening the comparison closes the consulta (PRD «Discovery view state»). */
  withComparison(view: DiscoveryView, loteIds: readonly string[]): DiscoveryView {
    const { consultaId: _closed, ...others } = view.search;

    return buildView({
      search: { ...others, comparisonLoteIds: [...loteIds] },
      selection: view.selection,
    });
  },

  closeComparison(view: DiscoveryView): DiscoveryView {
    const { comparisonLoteIds: _closed, ...others } = view.search;

    return buildView({ search: others, selection: view.selection });
  },

  /** A concurso that does not open, from the server, drops out of the view (design «Stale ids»). */
  withConsultaOutcome(view: DiscoveryView, outcome: ConcursoOutcome): DiscoveryView {
    return outcome.outcome === "refused" ? DiscoveryView.closeConcurso(view) : view;
  },

  /** Updates only the lote selection; never touches the place selection (PRD rule 3). */
  withLoteSelection(
    view: DiscoveryView,
    loteIds: readonly string[],
    mode: SelectionMode,
  ): DiscoveryView {
    return buildView({
      search: view.search,
      selection: {
        ...view.selection,
        loteIds: applySelectionMode(view.selection.loteIds, loteIds, mode),
      },
    });
  },

  /** Updates only the place selection; never touches the lote selection (PRD rule 3). */
  withPlaceSelection(
    view: DiscoveryView,
    placeIds: readonly string[],
    mode: SelectionMode,
  ): DiscoveryView {
    return buildView({
      search: view.search,
      selection: {
        ...view.selection,
        placeIds: applySelectionMode(view.selection.placeIds, placeIds, mode),
      },
    });
  },

  /** Empties one selection without affecting the other (PRD rule 3). */
  clearSelection(view: DiscoveryView, target: SelectionTarget): DiscoveryView {
    return buildView({
      search: view.search,
      selection:
        target === "lotes"
          ? { ...view.selection, loteIds: [] }
          : { ...view.selection, placeIds: [] },
    });
  },

  /** Keeps only selected lotes that are still listed (PRD rule 2, story 27). */
  pruneSelection(view: DiscoveryView, listedLoteIds: readonly string[]): DiscoveryView {
    const listed = new Set(listedLoteIds);
    const remaining = view.selection.loteIds.filter((id) => listed.has(id));

    if (remaining.length === view.selection.loteIds.length) return view;

    return buildView({
      search: view.search,
      selection: { ...view.selection, loteIds: remaining },
    });
  },

  /** Keeps only the selected places that the place tree still has, such as those inside the radius (PRD rule 2). */
  prunePlaceSelection(view: DiscoveryView, placeTree: PlaceNode): DiscoveryView {
    const remaining = prunePlaces(placeTree, view.selection.placeIds);

    if (remaining.length === view.selection.placeIds.length) return view;

    return buildView({
      search: view.search,
      selection: { ...view.selection, placeIds: remaining },
    });
  },

  /**
   * How the browser records this view after `previous`: opening or closing the consulta or the
   * comparison pushes an entry, so Back undoes it; a change that also changes the listing (filters,
   * the sort, «Limpar filtros») replaces the entry.
   */
  historyModeFor(view: DiscoveryView, previous: DiscoveryView): "push" | "replace" {
    const screenChanged =
      view.search.consultaId !== previous.search.consultaId ||
      !sameIds(view.search.comparisonLoteIds ?? [], previous.search.comparisonLoteIds ?? []);

    return screenChanged && DiscoveryView.sameListing(view, previous) ? "push" : "replace";
  },

  /**
   * The view to show when Back or Forward reaches the entry `reached` while the person shows
   * `current`: only the consulta and the comparison come from the entry, and the filters and the
   * sort stay as the person has them now (PRD story 23: Back does not undo them).
   */
  afterBack(reached: DiscoveryView, current: DiscoveryView): DiscoveryView {
    const { consultaId, comparisonLoteIds } = reached.search;
    const listing = DiscoveryView.listing(current);

    return DiscoveryView.make({ ...listing, consultaId, comparisonLoteIds });
  },

  /**
   * The address changes that show `view` after `previous`, so the browser's Back works as for the
   * person's own changes: a change of the filters or the sort replaces the entry, and opening or
   * closing the consulta or the comparison pushes one. A view that changes both makes two steps,
   * the filters first (keeping the consulta that was open; the comparison closes with them, PRD
   * rule 7, unless only the sort changed) and the consulta or comparison after, so Back closes it and keeps the filters. A view
   * that differs only in its selection makes none.
   */
  historyStepsTo(view: DiscoveryView, previous: DiscoveryView): readonly HistoryStep[] {
    if (!DiscoveryView.sameListing(view, previous)) {
      const { consultaId: _opened, comparisonLoteIds: _compared, ...listing } = view.search;

      const kept = previous.search.consultaId;

      // A change of the sort alone keeps the comparison that is open; the filters close it.
      const comparison = previous.search.comparisonLoteIds;

      const comparisonKept =
        comparison !== undefined && sameIds(comparison, view.search.comparisonLoteIds ?? []);

      const withConsulta: DiscoverySearch =
        kept === undefined ? listing : { ...listing, consultaId: kept };

      const filtered: DiscoverySearch = comparisonKept
        ? { ...withConsulta, comparisonLoteIds: comparison }
        : withConsulta;

      const first: HistoryStep = { search: filtered, replace: true };

      return DiscoveryView.same(DiscoveryView.make(filtered), DiscoveryView.make(view.search))
        ? [first]
        : [first, { search: view.search, replace: false }];
    }

    return DiscoveryView.same(DiscoveryView.make(view.search), DiscoveryView.make(previous.search))
      ? []
      : [{ search: view.search, replace: false }];
  },
};
