import type { ActionInputPayload } from "../../../../actions/actions.js";
import { lisbonDateTime } from "../../domain/lisbon.js";
import { categoriaName, distanceText, formatEuros, EMPTY } from "../../domain/loteFormat.js";
import type { LoteList } from "../../domain/loteList.js";
import type { ComparedLote } from "../getComparison/getComparison.useCase.js";
import type {
  ClearSelectionInputDto,
  FilterByPlacesInputDto,
  OpenScreenInputDto,
  SelectLotesInputDto,
  SetFiltersInputDto,
  SetSortInputDto,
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
      effect: `Filtrar lotes (limitado ao raio de pesquisa de ${companyRadiusKm} km)`,
    };

  return { outcome: "applied", effect: "Filtrar lotes" };
}

/** «2 concursos (3 lotes)», the size of the listing after a view action changed the search. */
export function presentListingCount(list: LoteList): string {
  return `${plural(list.groups.length, "concurso", "concursos")} (${plural(list.count, "lote", "lotes")})`;
}

/** The Portuguese effect of `clearFilters`. */
export function presentClearFiltersEffect(): string {
  return "Limpar filtros";
}

/** The Portuguese effect of `filterByPlaces`; an empty list removes the place filter. */
export function presentFilterByPlacesEffect(input: FilterByPlacesInputDto): string {
  if (input.places.length === 0) return "Retirar o filtro de locais";

  return `Filtrar por ${plural(input.places.length, "local", "locais")}`;
}

/** The Portuguese effect of `setSort`. */
export function presentSetSortEffect(input: SetSortInputDto): string {
  return input.sort === "deadline"
    ? "Ordenar por prazo de entrega"
    : "Ordenar por data de publicação";
}

/** The Portuguese effect of an applied `openConcurso`. */
export function presentOpenConcursoEffect(titulo: string): string {
  return `Abrir o concurso «${titulo}»`;
}

/** The Portuguese refusal of a concurso that is outside the radius, or one that is gone (PRD story 40). */
export function presentOpenConcursoRefusalEffect(
  reason: "outsideRadius" | "notFound",
  radiusKm: number,
): string {
  if (reason === "notFound") return "O concurso não foi encontrado.";

  return `O concurso está fora do raio de pesquisa de ${radiusKm} km.`;
}

/** The Portuguese effect of `closeConcurso`. */
export function presentCloseConcursoEffect(): string {
  return "Fechar o concurso";
}

const screenLabels = {
  descoberta: "Concursos dentro do raio",
  empresa: "Perfil da empresa",
} as const satisfies Record<OpenScreenInputDto["screen"], string>;

/** The Portuguese effect of `openScreen`: the screen by its title. */
export function presentOpenScreenEffect(input: OpenScreenInputDto): string {
  return `Abrir o ecrã «${screenLabels[input.screen]}»`;
}

/** What follows a listing count when the valor range is inverted and so is not applied. */
export function presentValorNotAppliedEffect(): string {
  return "; o valor mínimo supera o máximo e o filtro de valor não foi aplicado";
}

const NOT_GIVEN = "não indicado";

/** The rows of an opened comparison, in the order the person chose, for the model (design «Action catalogue»). */
export function presentComparisonRows(lotes: readonly ComparedLote[]): ActionInputPayload[] {
  return lotes.map((lote) => ({
    loteId: lote.id,
    numero: lote.numero,
    concurso: lote.concurso.titulo,
    obra: lote.obra,
    categoria: categoriaName(lote.categoria),
    valor: lote.valorCents === null ? NOT_GIVEN : formatEuros(lote.valorCents),
    prazoExecucao: lote.prazoExecucaoDias === null ? NOT_GIVEN : `${lote.prazoExecucaoDias} dias`,
    prazoEntrega:
      lote.concurso.deadline === null
        ? NOT_GIVEN
        : lisbonDateTime(new Date(lote.concurso.deadline)),
    plataforma: lote.concurso.plataforma ?? NOT_GIVEN,
    distrito: lote.place.distrito ?? EMPTY,
    concelho: lote.place.concelho ?? EMPTY,
    freguesia: lote.place.freguesia ?? EMPTY,
    distancia: distanceText(lote),
  }));
}
