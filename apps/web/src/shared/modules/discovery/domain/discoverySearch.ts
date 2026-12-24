import { POR_CLASSIFICAR, type CategoriaOfCpv } from "@prumod/shared/categorias";

export const filterEstados = ["aberto", "prazoTerminado", "intencaoCancelamento"] as const;

export type FilterEstado = (typeof filterEstados)[number];

export const filterCategorias = [
  "1",
  "2",
  "3",
  "4",
  "5",
  POR_CLASSIFICAR,
] as const satisfies readonly CategoriaOfCpv[];

export type FilterCategoria = CategoriaOfCpv;

export const sorts = ["publicationDate", "deadline"] as const;

export type Sort = (typeof sorts)[number];

export type DateRange = { readonly from?: string; readonly to?: string };

export type ValorRange = { readonly min?: number; readonly max?: number };

export const maxPlaceIds = 50;

export const maxEntidadeIds = 50;

export type DiscoverySearch = {
  readonly distanceKm?: number;
  readonly publicationDate: DateRange;
  readonly deadline: DateRange;
  readonly estado: FilterEstado[];
  readonly valor: ValorRange;
  readonly entidadeIds: string[];
  readonly categorias: FilterCategoria[];
  readonly placeIds: string[];
  readonly sort: Sort;
  readonly consultaId?: string;
  readonly comparisonLoteIds?: string[];
};

export const defaultSearch: DiscoverySearch = {
  publicationDate: {},
  deadline: {},
  estado: ["aberto"],
  valor: {},
  entidadeIds: [],
  categorias: [],
  placeIds: [],
  sort: "publicationDate",
};

export function normaliseEstados(estados: readonly FilterEstado[]) {
  return filterEstados.filter((estado) => estados.includes(estado));
}

export function normaliseEntidadeIds(entidadeIds: readonly string[]) {
  return [...new Set(entidadeIds)];
}

export function normaliseCategorias(categorias: readonly FilterCategoria[]) {
  return filterCategorias.filter((categoria) => categorias.includes(categoria));
}

export function normalisePlaceIds(placeIds: readonly string[]) {
  return [...new Set(placeIds)];
}
