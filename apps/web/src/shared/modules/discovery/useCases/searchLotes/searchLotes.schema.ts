import { z } from "zod";
import {
  defaultSearch,
  filterEstados,
  maxPlaceIds,
  normalisePlaceIds,
  normaliseEstados,
  sorts,
} from "../../domain/discoverySearch.js";
import type { DiscoverySearch } from "../../domain/discoverySearch.js";

const isoDate = z
  .string()
  .describe("Data no formato AAAA-MM-DD (calendário de Lisboa).")
  .refine((text) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;

    const date = new Date(`${text}T00:00:00Z`);

    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
  }, "Data inválida; use AAAA-MM-DD.");

const dateRangeSchema = z
  .object({
    from: isoDate.optional().describe("Data inicial (inclusiva), AAAA-MM-DD."),
    to: isoDate.optional().describe("Data final (inclusiva), AAAA-MM-DD."),
  })
  .strict();

/**
 * Input of the `searchLotes` read action: the page's filters and sort.
 * A distance above the company's radius is accepted so the action runs and reports `limited`.
 */
export const searchLotesInputSchema = z
  .object({
    distanceKm: z
      .number()
      .int()
      .min(1)
      .max(2000)
      .optional()
      .describe("Distância máxima em km inteiros (limitada ao raio da empresa)."),
    publicationDate: dateRangeSchema
      .optional()
      .describe("Intervalo da data de publicação do concurso (inclusivo)."),
    deadline: dateRangeSchema
      .optional()
      .describe("Intervalo do prazo de entrega das propostas (inclusivo)."),
    estado: z
      .array(z.enum(filterEstados))
      .max(filterEstados.length)
      .optional()
      .describe(
        "Estados a incluir (por omissão: ['aberto']; lista vazia inclui todos os estados).",
      ),
    sort: z
      .enum(sorts)
      .optional()
      .describe(
        "Ordenação: 'publicationDate' (mais recente primeiro) ou 'deadline' (mais próximo primeiro).",
      ),
    places: z
      .array(z.string().trim().min(1).max(120))
      .max(maxPlaceIds)
      .optional()
      .describe(
        "Locais a filtrar, dentro do raio: o nome do distrito, concelho ou freguesia ('Pombal', 'concelho de Pombal', 'freguesia de Pombal', 'Todo o concelho de Pombal', 'Todo o país'), ou o seu código CAOP. Um nome que serve a vários locais é recusado com os locais possíveis e os seus códigos; repita com o nome completo ou o código. Um local desconhecido ou fora do raio é recusado.",
      ),
  })
  .strict();

export type SearchLotesInputDto = z.infer<typeof searchLotesInputSchema>;

/**
 * Converts a read-tool search input into a complete DiscoverySearch with page defaults, with the
 * place ids its `places` resolved to.
 */
export function toDiscoverySearch(
  input: SearchLotesInputDto,
  placeIds: readonly string[],
): DiscoverySearch {
  const base: DiscoverySearch = {
    publicationDate: input.publicationDate ?? defaultSearch.publicationDate,
    deadline: input.deadline ?? defaultSearch.deadline,
    estado: input.estado === undefined ? [...defaultSearch.estado] : normaliseEstados(input.estado),
    placeIds: normalisePlaceIds(placeIds),
    sort: input.sort ?? defaultSearch.sort,
  };

  if (input.distanceKm === undefined) return base;

  return { ...base, distanceKm: input.distanceKm };
}
