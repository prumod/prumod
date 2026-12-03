/** The estados the filter offers; «Prazo não indicado» is not one (design #195). */
export const filterEstados = ["aberto", "prazoTerminado", "intencaoCancelamento"] as const;

export type FilterEstado = (typeof filterEstados)[number];

export const sorts = ["publicationDate", "deadline"] as const;

export type Sort = (typeof sorts)[number];

/** A range of Lisbon dates, YYYY-MM-DD, with both ends optional and included. */
export type DateRange = { readonly from?: string; readonly to?: string };

/** The most places one place filter names; the URL and the assistant's input are bounded by it. */
export const maxPlaceIds = 50;

/**
 * The part of the discovery view that the URL holds: the filters, the sort and the concurso open
 * in the consulta. Every field has a default, and the URL carries only what differs from it.
 */
export type DiscoverySearch = {
  /** A whole number of km; absent is the company's radius. */
  readonly distanceKm?: number;
  readonly publicationDate: DateRange;
  readonly deadline: DateRange;
  /** An empty list applies no estado filter. */
  readonly estado: FilterEstado[];
  /**
   * The place filter: the highest-level places chosen, each standing for its own places below it.
   * An empty list applies no place filter.
   */
  readonly placeIds: string[];
  readonly sort: Sort;
  /** The concurso in the consulta; absent is none. It never limits the listing. */
  readonly consultaId?: string;
};

export const defaultSearch: DiscoverySearch = {
  publicationDate: {},
  deadline: {},
  estado: ["aberto"],
  placeIds: [],
  sort: "publicationDate",
};

/** The estados in the filter's order, each once, so the same choice always has the same URL. */
export function normaliseEstados(estados: readonly FilterEstado[]) {
  return filterEstados.filter((estado) => estados.includes(estado));
}

/** Each place once, in the order chosen, so the same choice always has the same URL. */
export function normalisePlaceIds(placeIds: readonly string[]) {
  return [...new Set(placeIds)];
}
