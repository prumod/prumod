import type { ActionInputPayload, ActionInputValue } from "../../../../shared/actions/actions.js";
import type { Estado } from "../../domain/estado.js";
import type { LoteList } from "../../domain/loteList.js";
import { formatEuros, presentLoteList } from "../../domain/loteList.presenter.js";
import type { SearchLotesInput } from "./searchLotes.schema.js";

const MAX_SUMMARY_CONCURSOS = 10;

const estadoNames: Record<Estado, string> = {
  aberto: "Aberto",
  prazoTerminado: "Prazo terminado",
  prazoNaoIndicado: "Prazo não indicado",
  intencaoCancelamento: "Intenção de cancelamento",
};

function plural(count: number, singular: string, pluralWord: string) {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

function portugueseDate(iso: string) {
  const [year, month, day] = iso.split("-");

  return `${day}/${month}/${year}`;
}

function describeDateRange(label: string, range: { readonly from?: string; readonly to?: string }) {
  if (range.from !== undefined && range.to !== undefined) {
    if (range.from === range.to) return `${label} em ${portugueseDate(range.from)}`;

    return `${label} de ${portugueseDate(range.from)} a ${portugueseDate(range.to)}`;
  }

  if (range.from !== undefined) return `${label} desde ${portugueseDate(range.from)}`;

  if (range.to !== undefined) return `${label} até ${portugueseDate(range.to)}`;

  return null;
}

export type PresentedSearchStep = {
  readonly outcome: "applied" | "limited";
  readonly effect: string;
};

/**
 * Formats the Portuguese step outcome and effect for one `searchLotes` read call
 * (PRD story 36, design «Action catalogue»).
 */
export function presentSearchLotesStep(
  input: SearchLotesInput,
  list: LoteList,
  companyRadiusKm: number,
): PresentedSearchStep {
  const limited = input.distanceKm !== undefined && input.distanceKm > companyRadiusKm;
  const parts: string[] = [];

  if (limited) parts.push(`limitado ao raio de ${companyRadiusKm} km`);
  else if (input.distanceKm !== undefined) parts.push(`até ${input.distanceKm} km`);
  else parts.push(`até ${list.filters.distanceKm} km`);

  if (input.publicationDate) {
    const described = describeDateRange("publicados", input.publicationDate);

    if (described !== null) parts.push(described);
  }

  if (input.deadline) {
    const described = describeDateRange("prazo", input.deadline);

    if (described !== null) parts.push(described);
  }

  if (input.placeIds !== undefined && input.placeIds.length > 0) {
    parts.push(input.placeIds.length === 1 ? "um local" : `${input.placeIds.length} locais`);
  }

  if (input.estado !== undefined) {
    parts.push(
      input.estado.length === 0
        ? "todos os estados"
        : `estado ${input.estado.map((each) => estadoNames[each]).join(", ")}`,
    );
  }

  if (input.sort === "deadline") parts.push("ordenados por prazo de entrega");

  const summary = `${plural(list.groups.length, "concurso", "concursos")} (${plural(list.count, "lote", "lotes")})`;

  return {
    outcome: limited ? "limited" : "applied",
    effect: `Pesquisar lotes (${parts.join("; ")}) → ${summary}`,
  };
}

/**
 * Structured listing summary for the model (design «Action catalogue», «Model input»):
 * total counts and the first 10 concursos with ids, titles, estados, dates and lotes.
 */
export function presentListingSummary(
  list: LoteList,
  companyRadiusKm: number,
  requestedDistanceKm?: number,
): ActionInputPayload {
  const table = presentLoteList(list);
  const limited = requestedDistanceKm !== undefined && requestedDistanceKm > companyRadiusKm;

  const concursos: ActionInputValue[] = list.groups
    .slice(0, MAX_SUMMARY_CONCURSOS)
    .map((group, index): ActionInputPayload => {
      const presented = table.groups[index]!;

      return {
        concursoId: group.concursoId,
        titulo: group.titulo,
        publicationDate: group.publicationDate,
        deadline: presented.prazo,
        estado: presented.estado,
        lotes: group.lotes.map((lote, loteIndex): ActionInputPayload => {
          const presentedLote = presented.lotes[loteIndex]!;

          return {
            loteId: lote.id,
            numero: lote.numero,
            obra: lote.obra,
            categoria: presentedLote.categoria,
            valor: lote.valorCents === null ? "não indicado" : formatEuros(lote.valorCents),
            distrito: presentedLote.distrito,
            concelho: presentedLote.concelho,
            freguesia: presentedLote.freguesia,
            distancia: presentedLote.distancia,
            avisos: presentedLote.avisos,
          };
        }),
      };
    });

  return {
    totalConcursos: list.groups.length,
    totalLotes: list.count,
    effectiveDistanceKm: list.filters.distanceKm,
    companyRadiusKm,
    limitedToRadius: limited,
    shownConcursos: concursos.length,
    concursos,
  };
}
