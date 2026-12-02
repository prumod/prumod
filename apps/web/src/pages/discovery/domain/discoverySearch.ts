/** The estados the filter offers; «Prazo não indicado» is not one (design #195). */
export const filterEstados = ["aberto", "prazoTerminado", "intencaoCancelamento"] as const;

export type FilterEstado = (typeof filterEstados)[number];

export const sorts = ["publicationDate", "deadline"] as const;

export type Sort = (typeof sorts)[number];

/** A range of Lisbon dates, YYYY-MM-DD, with both ends optional and included. */
export type DateRange = { readonly from?: string; readonly to?: string };

/**
 * The part of the discovery view that the URL holds: the filters and the sort. Every field has a
 * default, and the URL carries only what differs from it.
 */
export type DiscoverySearch = {
  /** A whole number of km; absent is the company's radius. */
  readonly distanceKm?: number;
  readonly publicationDate: DateRange;
  readonly deadline: DateRange;
  /** An empty list applies no estado filter. */
  readonly estado: FilterEstado[];
  readonly sort: Sort;
};

export const defaultSearch: DiscoverySearch = {
  publicationDate: {},
  deadline: {},
  estado: ["aberto"],
  sort: "publicationDate",
};

/** The estados in the filter's order, each once, so the same choice always has the same URL. */
export function normaliseEstados(estados: readonly FilterEstado[]) {
  return filterEstados.filter((estado) => estados.includes(estado));
}
