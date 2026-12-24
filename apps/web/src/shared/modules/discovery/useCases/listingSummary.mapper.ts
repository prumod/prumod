import type { ActionInputPayload, ActionInputValue } from "../../../actions/actions.js";
import type { Estado } from "../domain/estado.js";
import type { LoteList } from "../domain/loteList.js";
import {
  EMPTY,
  categoriaName,
  distanceText,
  estadoLabels,
  formatEuros,
  plural,
  prazoText,
  warningLabels,
} from "../domain/loteFormat.js";
import { lisbonDateTime } from "../domain/lisbon.js";
import { isValorInverted } from "../domain/ValorFilter.js";
import type { SearchLotesInputDto } from "./searchLotes/searchLotes.schema.js";

const MAX_SUMMARY_CONCURSOS = 10;

const MAX_LOTES_PER_CONCURSO = 5;
const MAX_SUMMARY_LOTES = 24;

const MAX_OBRA_CHARS = 120;

function clipped(text: string, limit: number) {
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
}

const estadoNames: Record<Estado, string> = {
  aberto: "Aberto",
  prazoTerminado: "Prazo terminado",
  prazoNaoIndicado: "Prazo não indicado",
  intencaoCancelamento: "Intenção de cancelamento",
};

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

function describeValorRange(range: { readonly min?: number; readonly max?: number }) {
  if (isValorInverted(range)) {
    return "filtro de valor não aplicado (mínimo superior ao máximo)";
  }

  if (range.min !== undefined && range.max !== undefined) {
    return `valor entre ${formatEuros(range.min * 100)} e ${formatEuros(range.max * 100)}`;
  }

  if (range.min !== undefined) return `valor desde ${formatEuros(range.min * 100)}`;

  if (range.max !== undefined) return `valor até ${formatEuros(range.max * 100)}`;

  return null;
}

export type PresentedSearchStep = {
  readonly outcome: "applied" | "limited";
  readonly effect: string;
};

export function presentSearchLotesStep(
  input: SearchLotesInputDto,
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

  if (input.valor) {
    const described = describeValorRange(input.valor);

    if (described !== null) parts.push(described);
  }

  if (input.entidades !== undefined && input.entidades.length > 0) {
    parts.push(
      input.entidades.length === 1
        ? `entidade ${input.entidades[0]}`
        : `${input.entidades.length} entidades`,
    );
  }

  if (input.categorias !== undefined && input.categorias.length > 0) {
    parts.push(
      input.categorias.length === 1
        ? `categoria ${input.categorias[0]}`
        : `${input.categorias.length} categorias`,
    );
  }

  if (input.places !== undefined && input.places.length > 0) {
    parts.push(input.places.length === 1 ? "um local" : `${input.places.length} locais`);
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

export function presentListingSummary(
  list: LoteList,
  companyRadiusKm: number,
  requestedDistanceKm?: number,
): ActionInputPayload {
  const limited = requestedDistanceKm !== undefined && requestedDistanceKm > companyRadiusKm;

  const groups = list.groups.slice(0, MAX_SUMMARY_CONCURSOS);

  const shares = Array.from({ length: MAX_LOTES_PER_CONCURSO }, (_, round) =>
    groups.flatMap((group, index) => (group.lotes.length > round ? [index] : [])),
  )
    .flat()
    .slice(0, MAX_SUMMARY_LOTES);

  const listed = groups.map((_, index) => shares.filter((each) => each === index).length);

  const concursos: ActionInputValue[] = groups.map((group, index): ActionInputPayload => {
    const count = listed[index] ?? 0;
    const notShown = group.lotes.length - count;

    return {
      concursoId: group.concursoId,
      titulo: group.titulo,
      publicationDate: group.publicationDate,
      deadline: prazoText(group.deadline),
      prazoEntrega: group.deadline === null ? null : lisbonDateTime(new Date(group.deadline)),
      estado: estadoLabels[group.estado],
      lotes: group.lotes.slice(0, count).map((lote): ActionInputPayload => ({
        loteId: lote.id,
        numero: lote.numero,
        obra: clipped(lote.obra, MAX_OBRA_CHARS),
        categoria: categoriaName(lote.categoria),
        valor: lote.valorCents === null ? "não indicado" : formatEuros(lote.valorCents),
        distrito: lote.place.distrito ?? EMPTY,
        concelho: lote.place.concelho ?? EMPTY,
        freguesia: lote.place.freguesia ?? EMPTY,
        distancia: distanceText(lote),
        avisos: lote.warnings.map((warning) => warningLabels[warning]),
      })),
      lotesNotShown: notShown,
    };
  });

  const omittedLotes = list.count - listed.reduce((total, count) => total + count, 0);

  return {
    totalConcursos: list.groups.length,
    totalLotes: list.count,
    effectiveDistanceKm: list.filters.distanceKm,
    valorApplied: list.filters.valorApplied,
    companyRadiusKm,
    limitedToRadius: limited,
    shownConcursos: concursos.length,
    concursos,
    omittedLotes,
    note:
      omittedLotes > 0
        ? `e mais ${omittedLotes} lotes não mostrados; restrinja a pesquisa para os ver`
        : null,
  };
}
