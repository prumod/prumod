import { ValueObject } from "@prumod/shared/model";
import { defaultSearch, normalisePlaceIds, normaliseEstados } from "./discoverySearch.js";
import type { DateRange, DiscoverySearch, FilterEstado, Sort } from "./discoverySearch.js";
import type { ConcursoOutcome } from "./concurso.js";

/** What a change to the filters says: only the filters it names change. */
export type FiltersPatch = {
  readonly distanceKm?: number;
  readonly publicationDate?: DateRange;
  readonly deadline?: DateRange;
  readonly estado?: readonly FilterEstado[];
};

/**
 * What the person sees of the discovery: the filters, the sort and the concurso in the consulta,
 * which the URL keeps. Each change returns a new view. Slice 10 adds the consulta; the selection
 * and the comparison join it in later slices.
 */
export class DiscoveryView extends ValueObject<{ search: DiscoverySearch }> {
  static initial() {
    return new DiscoveryView({ search: defaultSearch });
  }

  static of(search: DiscoverySearch) {
    return new DiscoveryView({ search });
  }

  get search() {
    return this.props.search;
  }

  /** The search the listing depends on: the open consulta does not change which lotes are listed. */
  get listing(): DiscoverySearch {
    const { consultaId: _open, ...filters } = this.props.search;

    return filters;
  }

  /** A distance at or above the radius is no filter, because the search never goes past it. */
  withFilters(patch: FiltersPatch, radius: { km: number }) {
    const { distanceKm: current, ...others } = this.props.search;

    const search: DiscoverySearch = {
      ...others,
      publicationDate: patch.publicationDate ?? others.publicationDate,
      deadline: patch.deadline ?? others.deadline,
      estado: normaliseEstados(patch.estado ?? others.estado),
    };

    const asked = "distanceKm" in patch ? patch.distanceKm : current;

    return new DiscoveryView({
      search:
        asked === undefined || asked >= radius.km
          ? search
          : { ...search, distanceKm: Math.max(1, asked) },
    });
  }

  /** Back to the defaults of the filters; the sort and the open consulta stay (PRD stories 19, 23). */
  clearFilters() {
    const { consultaId } = this.props.search;
    const cleared: DiscoverySearch = { ...defaultSearch, sort: this.props.search.sort };

    return new DiscoveryView({
      search: consultaId === undefined ? cleared : { ...cleared, consultaId },
    });
  }

  withSort(sort: Sort) {
    return new DiscoveryView({ search: { ...this.props.search, sort } });
  }

  /** The chosen places become the place filter, replacing the one before; none removes it. */
  filterByPlaces(placeIds: readonly string[]) {
    return new DiscoveryView({
      search: { ...this.props.search, placeIds: normalisePlaceIds(placeIds) },
    });
  }

  openConcurso(concursoId: string) {
    return new DiscoveryView({ search: { ...this.props.search, consultaId: concursoId } });
  }

  closeConcurso() {
    const { consultaId: _closed, ...others } = this.props.search;

    return new DiscoveryView({ search: others });
  }

  /** A concurso that does not open, from the server, drops out of the view (design «Stale ids»). */
  withConsultaOutcome(outcome: ConcursoOutcome) {
    return outcome.outcome === "refused" ? this.closeConcurso() : this;
  }

  /**
   * How the browser records this view after `previous`: a change of the open concurso pushes an
   * entry, so Back closes it; filters, the sort and «Limpar filtros» replace the entry.
   */
  historyModeFor(previous: DiscoveryView): "push" | "replace" {
    return this.search.consultaId === previous.search.consultaId ? "replace" : "push";
  }
}
