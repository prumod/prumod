import type { LoteList } from "../../domain/loteList.js";
import type {
  ClearSelectionInputDto,
  SelectLotesInputDto,
  SetFiltersInputDto,
} from "./changeView.schema.js";

function plural(count: number, singular: string, pluralWord: string): string {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

/** The Portuguese effect of an applied `compareLotes` view action. */
export function presentCompareLotesEffect(count: number): string {
  return `Comparar ${plural(count, "lote", "lotes")}.`;
}

/** The Portuguese refusal of a comparison whose size is not 2 to 4 (design «Comparison size»). */
export function presentComparisonSizeEffect(count: number): string {
  return `Comparar aceita 2 a 4 lotes; foram pedidos ${count}.`;
}

/** The Portuguese refusal of a comparison with a lote outside the radius, or one that is gone (PRD rule 14). */
export function presentComparisonRefusalEffect(
  reason: "outsideRadius" | "notFound",
  radiusKm: number,
): string {
  if (reason === "notFound") return "Um lote da comparação já não existe.";

  return `Um lote da comparação está fora do raio de pesquisa de ${radiusKm} km.`;
}

/** The Portuguese effect of `closeComparison`. */
export function presentCloseComparisonEffect(): string {
  return "Fechar a comparação.";
}

/** The Portuguese effect of an applied `selectLotes` view action. */
export function presentSelectLotesEffect(input: SelectLotesInputDto): string {
  const count = plural(input.loteIds.length, "lote", "lotes");

  switch (input.mode) {
    case "replace":
      return `Selecionar ${count}.`;
    case "add":
      return `Acrescentar ${count} à seleção.`;
    case "remove":
      return `Retirar ${count} da seleção.`;
  }
}

/** The Portuguese refusal that names the lote ids the table does not list (decision #275-4). */
export function presentUnlistedLotesEffect(unlistedIds: readonly string[]): string {
  if (unlistedIds.length === 1) return `Lote não listado: ${unlistedIds[0]}.`;

  return `Lotes não listados: ${unlistedIds.join(", ")}.`;
}

/** The Portuguese effect of `clearSelection`. */
export function presentClearSelectionEffect(input: ClearSelectionInputDto): string {
  return input.target === "lotes" ? "Limpar a seleção de lotes." : "Limpar a seleção de locais.";
}

export type PresentedFiltersStep = {
  readonly outcome: "applied" | "limited";
  readonly effect: string;
};

/** The Portuguese outcome and effect of `setFilters`; a distance past the radius is limited to it. */
export function presentSetFiltersEffect(
  input: SetFiltersInputDto,
  companyRadiusKm: number,
): PresentedFiltersStep {
  if (input.distanceKm !== undefined && input.distanceKm > companyRadiusKm)
    return {
      outcome: "limited",
      effect: `Filtrar lotes (limitado ao raio de ${companyRadiusKm} km)`,
    };

  return { outcome: "applied", effect: "Filtrar lotes" };
}

/** «2 concursos (3 lotes)», the size of the listing after a view action changed the search. */
export function presentListingCount(list: LoteList): string {
  return `${plural(list.groups.length, "concurso", "concursos")} (${plural(list.count, "lote", "lotes")})`;
}
