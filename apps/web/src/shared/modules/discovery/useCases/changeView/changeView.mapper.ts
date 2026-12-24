import type { ActionInputPayload } from "../../../../actions/actions.js";
import { lisbonDateTime } from "../../domain/lisbon.js";
import {
  categoriaName,
  distanceText,
  formatEuros,
  plural,
  EMPTY,
} from "../../domain/loteFormat.js";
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

export function presentCompareLotesEffect(count: number): string {
  return `Comparar ${plural(count, "lote", "lotes")}.`;
}

export function presentComparisonSizeEffect(count: number): string {
  return `Comparar aceita 2 a 4 lotes; foram pedidos ${count}.`;
}

export function presentCloseComparisonEffect(): string {
  return "Fechar a comparação.";
}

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

export function presentUnlistedLotesEffect(unlistedIds: readonly string[]): string {
  if (unlistedIds.length === 1) return `Lote não listado: ${unlistedIds[0]}.`;

  return `Lotes não listados: ${unlistedIds.join(", ")}.`;
}

export function presentClearSelectionEffect(input: ClearSelectionInputDto): string {
  return input.target === "lotes" ? "Limpar a seleção de lotes." : "Limpar a seleção de locais.";
}

export type PresentedFiltersStep = {
  readonly outcome: "applied" | "limited";
  readonly effect: string;
};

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

export function presentListingCount(list: LoteList): string {
  return `${plural(list.groups.length, "concurso", "concursos")} (${plural(list.count, "lote", "lotes")})`;
}

export function presentClearFiltersEffect(): string {
  return "Limpar filtros";
}

export function presentFilterByPlacesEffect(input: FilterByPlacesInputDto): string {
  if (input.places.length === 0) return "Retirar o filtro de locais";

  return `Filtrar por ${plural(input.places.length, "local", "locais")}`;
}

export function presentSetSortEffect(input: SetSortInputDto): string {
  return input.sort === "deadline"
    ? "Ordenar por prazo de entrega"
    : "Ordenar por data de publicação";
}

export function presentOpenConcursoEffect(titulo: string): string {
  return `Abrir o concurso «${titulo}»`;
}

export function presentCloseConcursoEffect(): string {
  return "Fechar o concurso";
}

const screenLabels = {
  descoberta: "Concursos dentro do raio",
  empresa: "Perfil da empresa",
} as const satisfies Record<OpenScreenInputDto["screen"], string>;

export function presentOpenScreenEffect(input: OpenScreenInputDto): string {
  return `Abrir o ecrã «${screenLabels[input.screen]}»`;
}

export function presentValorNotAppliedEffect(): string {
  return "; o valor mínimo supera o máximo e o filtro de valor não foi aplicado";
}

const NOT_GIVEN = "não indicado";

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
