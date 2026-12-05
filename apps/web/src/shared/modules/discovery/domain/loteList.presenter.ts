import { POR_CLASSIFICAR, categorias } from "@prumod/shared/categorias";
import type { Estado } from "./estado.js";
import { lisbonDateTime } from "./lisbon.js";
import type { ListedLote, LoteList, LoteWarning, RecolhaDate } from "./loteList.js";

export const estadoLabels = {
  aberto: "Aberto",
  prazoTerminado: "Prazo terminado",
  prazoNaoIndicado: "Prazo não indicado",
  intencaoCancelamento: "Intenção de cancelamento",
} as const satisfies Record<Estado, string>;

export const warningLabels = {
  variosLocais: "Vários locais",
  localizacaoDesconhecida: "Localização desconhecida",
  valorNaoIndicado: "Valor não indicado no anúncio",
  lotesAlterados: "Lotes alterados no anúncio",
} as const satisfies Record<LoteWarning, string>;

export type LoteRow = {
  numero: number;
  obra: string;
  categoria: string;
  valor: string;
  distrito: string;
  concelho: string;
  freguesia: string;
  distancia: string;
  avisos: string[];
};

export type ConcursoGroupView = {
  concursoId: string;
  titulo: string;
  estado: string;
  prazo: string;
  lotes: LoteRow[];
};

/** A link to a publication date's anúncios in the Diário da República. */
export type DiarioLink = { readonly date: string; readonly label: string; readonly href: string };

/**
 * The recolha message above the table: one line for a single date, or one warning for a range whose
 * recolhas failed, with a link for each failed date.
 */
export type RecolhaNotice =
  | { readonly kind: "day"; readonly text: string }
  | {
      readonly kind: "failedDates";
      readonly title: string;
      readonly dates: readonly DiarioLink[];
    };

export type LoteTable = {
  /** «3 lotes». */
  count: string;
  groups: ConcursoGroupView[];
  /** The recolha message, or null when no date's recolha calls for one. */
  recolha: RecolhaNotice | null;
  /** «Não há concursos para mostrar», the one message of an empty table with no recolha message; else null. */
  empty: string | null;
};

const EMPTY = "—";

/** 412000_00 → «412 000 €»; with cents, «412 000,50 €». */
export function formatEuros(cents: number) {
  const euros = Math.trunc(cents / 100);
  const rest = cents % 100;
  const grouped = String(euros).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

  return `${grouped}${rest === 0 ? "" : "," + String(rest).padStart(2, "0")} €`;
}

export function formatCount(count: number) {
  return `${count} ${count === 1 ? "lote" : "lotes"}`;
}

export function categoriaName(categoria: string) {
  if (categoria === POR_CLASSIFICAR) return "Por classificar";

  return categorias.find((each) => each.id === categoria)?.name ?? "Por classificar";
}

/** «2026-12-02» → «02/12/2026». */
function portugueseDate(date: string) {
  const [year, month, day] = date.split("-");

  return `${day}/${month}/${year}`;
}

// The Diário da República has no per-date address that the project has checked, so every link opens
// its home page, and the label names the date.
const DIARIO_HOME = "https://diariodarepublica.pt/dr/home";

function diarioLinkOf(date: string): DiarioLink {
  return { date, label: `Diário da República de ${portugueseDate(date)}`, href: DIARIO_HOME };
}

function dayText({ date, state }: RecolhaDate): string | null {
  const day = portugueseDate(date);

  if (state === "correuSemConcursos") return `Não houve concursos publicados em ${day}.`;

  if (state === "falhou")
    return `A recolha de ${day} falhou; os concursos desse dia podem estar incompletos.`;

  if (state === "aindaNaoCorreu") return `A recolha de ${day} ainda não correu.`;

  return null;
}

/** The message for the publication range: a single date speaks for itself, a range warns about its failed dates. */
function recolhaNoticeOf(recolhas: readonly RecolhaDate[]): RecolhaNotice | null {
  const [only] = recolhas;

  if (recolhas.length === 1 && only !== undefined) {
    const text = dayText(only);

    return text === null ? null : { kind: "day", text };
  }

  const failed = recolhas.filter((each) => each.state === "falhou");

  if (failed.length === 0) return null;

  return {
    kind: "failedDates",
    title: "A recolha falhou nestas datas:",
    dates: failed.map((each) => diarioLinkOf(each.date)),
  };
}

/** «4 km», or «≈ 23 km» when the lote's point is the concelho's; the dash when it has no point. */
export function distanceText(lote: Pick<ListedLote, "distanceKm" | "pointApproximate">) {
  if (lote.distanceKm === null) return EMPTY;

  return `${lote.pointApproximate ? "≈ " : ""}${lote.distanceKm} km`;
}

/** The Portuguese text of the table that the discovery page draws. */
export function presentLoteList(list: LoteList): LoteTable {
  const recolha = recolhaNoticeOf(list.recolhas);

  return {
    count: formatCount(list.count),
    recolha,
    empty: list.count === 0 && recolha === null ? "Não há concursos para mostrar" : null,
    groups: list.groups.map((group) => ({
      concursoId: group.concursoId,
      titulo: group.titulo,
      estado: estadoLabels[group.estado],
      prazo:
        "Prazo de entrega: " +
        (group.deadline === null
          ? "o anúncio remete para a plataforma"
          : lisbonDateTime(new Date(group.deadline))),
      lotes: group.lotes.map((lote) => ({
        numero: lote.numero,
        obra: lote.obra,
        categoria: categoriaName(lote.categoria),
        valor: lote.valorCents === null ? EMPTY : formatEuros(lote.valorCents),
        distrito: lote.place.distrito ?? EMPTY,
        concelho: lote.place.concelho ?? EMPTY,
        freguesia: lote.place.freguesia ?? EMPTY,
        distancia: distanceText(lote),
        avisos: lote.warnings.map((warning) => warningLabels[warning]),
      })),
    })),
  };
}
