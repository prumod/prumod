import { z } from "zod";
import { filterEstados, maxEntidadeIds, maxPlaceIds, sorts } from "../../domain/discoverySearch.js";
import { isoDateSchema } from "../../domain/isoDate.schema.js";

const dateRangeSchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .strict();

const wholeEuros = z.number().int().min(0).max(1_000_000_000_000);

const valorRangeSchema = z
  .object({
    min: wholeEuros.optional(),
    max: wholeEuros.optional(),
  })
  .strict();

export const selectionModes = ["replace", "add", "remove"] as const;

export const selectionTargets = ["lotes", "places"] as const;

export const screens = ["descoberta", "empresa"] as const;

export type Screen = (typeof screens)[number];

const MAX_SELECTED = 1_000;

export const selectLotesInputSchema = z
  .object({
    loteIds: z.array(z.uuid()).min(1).max(MAX_SELECTED),
    mode: z.enum(selectionModes),
  })
  .strict();

export type SelectLotesInputDto = z.infer<typeof selectLotesInputSchema>;

export const clearSelectionInputSchema = z
  .object({
    target: z.enum(selectionTargets),
  })
  .strict();

export type ClearSelectionInputDto = z.infer<typeof clearSelectionInputSchema>;

export const setFiltersInputSchema = z
  .object({
    distanceKm: z.number().int().min(1).max(2000).optional(),
    publicationDate: dateRangeSchema.optional(),
    deadline: dateRangeSchema.optional(),
    estado: z.array(z.enum(filterEstados)).max(20).optional(),
    valor: valorRangeSchema.optional(),
    entidades: z
      .array(z.string().trim().min(1).max(200))
      .max(maxEntidadeIds)
      .optional()
      .describe(
        "Entidades adjudicantes a filtrar, pelo nome (ou id) entre as opções oferecidas pelos restantes filtros; uma lista vazia retira o filtro.",
      ),
    categorias: z
      .array(z.string().trim().min(1).max(120))
      .max(20)
      .optional()
      .describe(
        "Categorias a filtrar, entre as do alvará da empresa (por exemplo '1.ª Edifícios e património construído' ou '1') e 'Por classificar'; uma lista vazia retira o filtro.",
      ),
  })
  .strict();

export type SetFiltersInputDto = z.infer<typeof setFiltersInputSchema>;

export const clearFiltersInputSchema = z.object({}).strict();

export type ClearFiltersInputDto = z.infer<typeof clearFiltersInputSchema>;

export const filterByPlacesInputSchema = z
  .object({
    places: z
      .array(z.string().trim().min(1).max(120))
      .max(maxPlaceIds)
      .describe(
        "Locais a filtrar, dentro do raio: o nome do distrito, concelho ou freguesia, ou o seu código CAOP; uma lista vazia retira o filtro.",
      ),
  })
  .strict();

export type FilterByPlacesInputDto = z.infer<typeof filterByPlacesInputSchema>;

export const setSortInputSchema = z
  .object({
    sort: z.enum(sorts),
  })
  .strict();

export type SetSortInputDto = z.infer<typeof setSortInputSchema>;

export const openConcursoInputSchema = z
  .object({
    concursoId: z.uuid(),
  })
  .strict();

export type OpenConcursoInputDto = z.infer<typeof openConcursoInputSchema>;

export const closeConcursoInputSchema = z.object({}).strict();

export type CloseConcursoInputDto = z.infer<typeof closeConcursoInputSchema>;

export const openScreenInputSchema = z
  .object({
    screen: z.enum(screens),
  })
  .strict();

export type OpenScreenInputDto = z.infer<typeof openScreenInputSchema>;

export const compareLotesInputSchema = z
  .object({
    loteIds: z.array(z.uuid()).max(50),
  })
  .strict();

export type CompareLotesInputDto = z.infer<typeof compareLotesInputSchema>;

export const closeComparisonInputSchema = z.object({}).strict();

export type CloseComparisonInputDto = z.infer<typeof closeComparisonInputSchema>;

export type ViewAction =
  | { readonly name: "selectLotes"; readonly input: SelectLotesInputDto }
  | { readonly name: "clearSelection"; readonly input: ClearSelectionInputDto }
  | { readonly name: "setFilters"; readonly input: SetFiltersInputDto }
  | { readonly name: "clearFilters"; readonly input: ClearFiltersInputDto }
  | { readonly name: "filterByPlaces"; readonly input: FilterByPlacesInputDto }
  | { readonly name: "setSort"; readonly input: SetSortInputDto }
  | { readonly name: "openConcurso"; readonly input: OpenConcursoInputDto }
  | { readonly name: "closeConcurso"; readonly input: CloseConcursoInputDto }
  | { readonly name: "openScreen"; readonly input: OpenScreenInputDto }
  | { readonly name: "compareLotes"; readonly input: CompareLotesInputDto }
  | { readonly name: "closeComparison"; readonly input: CloseComparisonInputDto };
