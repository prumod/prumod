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
    placeIds: z
      .array(z.string().min(1).max(24))
      .max(maxPlaceIds)
      .optional()
      .describe(
        "Códigos dos locais a filtrar, dentro do raio: distrito, concelho ou freguesia (código CAOP), 'pais:todo', ou o código de um local especial ('<código>:todo', '<código>:porIdentificar'). Um código de local que não existe é recusado.",
      ),
  })
  .strict();

export type SearchLotesInput = z.infer<typeof searchLotesInputSchema>;

/** Converts a read-tool search input into a complete DiscoverySearch with page defaults. */
export function toDiscoverySearch(input: SearchLotesInput): DiscoverySearch {
  const base: DiscoverySearch = {
    publicationDate: input.publicationDate ?? defaultSearch.publicationDate,
    deadline: input.deadline ?? defaultSearch.deadline,
    estado: input.estado === undefined ? [...defaultSearch.estado] : normaliseEstados(input.estado),
    placeIds: normalisePlaceIds(input.placeIds ?? defaultSearch.placeIds),
    sort: input.sort ?? defaultSearch.sort,
  };

  if (input.distanceKm === undefined) return base;

  return { ...base, distanceKm: input.distanceKm };
}
