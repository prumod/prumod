import { ValueObject } from "@prumod/shared/model";
import { defaultSearch, normalisePlaceIds, normaliseEstados } from "./discoverySearch.js";
import type { DateRange, DiscoverySearch, FilterEstado, Sort } from "./discoverySearch.js";

/** What a change to the filters says: only the filters it names change. */
export type FiltersPatch = {
  readonly distanceKm?: number;
  readonly publicationDate?: DateRange;
  readonly deadline?: DateRange;
  readonly estado?: readonly FilterEstado[];
};

/**
 * What the person sees of the discovery: the filters and the sort, which the URL keeps. Each
 * change returns a new view. Slice 06 holds the search alone; the selection, the consulta and the
 * comparison join it in later slices.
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

  /** Back to the defaults of the filters; the sort stays (PRD story 19). */
  clearFilters() {
    return new DiscoveryView({ search: { ...defaultSearch, sort: this.props.search.sort } });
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

  /**
   * How the browser records this view after `previous`. Filters, the sort and «Limpar filtros»
   * replace the history entry; only a change of screen, consulta or comparison pushes one, and
   * this view holds none of those yet.
   */
  historyModeFor(_previous: DiscoveryView): "push" | "replace" {
    return "replace";
  }
}
