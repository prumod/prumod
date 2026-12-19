import { concursoFields } from "./concursoFacts.viewModel.js";
import {
  EMPTY,
  distanceText,
  estadoLabels,
  formatCount,
  formatEuros,
  portugueseDate,
  prazoText,
  warningLabels,
  type LoteList,
  type RecolhaDate,
} from "../../../shared/modules/discovery/discovery.js";
import { LoteCategoriaViewModel } from "./loteCategoria.viewModel.js";

export type LoteRowViewModel = {
  id: string;
  numero: number;
  obra: string;
  categoria: LoteCategoriaViewModel;
  valor: string;
  distrito: string;
  concelho: string;
  freguesia: string;
  distancia: string;
  avisos: string[];
};

export type ConcursoGroupViewModel = {
  fields: ReturnType<typeof concursoFields>;
  concursoId: string;
  titulo: string;
  estado: string;
  /** The mark «Alterado» of a concurso with more than one anúncio. */
  alterado: boolean;
  prazo: string;
  lotes: LoteRowViewModel[];
};

/** A link to a publication date's anúncios in the Diário da República. */
export type DiarioLinkViewModel = {
  readonly date: string;
  readonly label: string;
  readonly href: string;
};

/**
 * The recolha message above the table: one line for a single date, or one warning for a range whose
 * recolhas failed, with a link for each failed date.
 */
export type RecolhaNoticeViewModel =
  | { readonly kind: "day"; readonly text: string }
  | {
      readonly kind: "failedDates";
      readonly title: string;
      readonly dates: readonly DiarioLinkViewModel[];
    };

export type LoteTableViewModel = {
  /** «3 lotes». */
  count: string;
  groups: ConcursoGroupViewModel[];
  /** The recolha message, or null when no date's recolha calls for one. */
  recolha: RecolhaNoticeViewModel | null;
  /** «Não há concursos para mostrar», the one message of an empty table with no recolha message; else null. */
  empty: string | null;
};

// The Diário da República has no per-date address that the project has checked, so every link opens
// its home page, and the label names the date.
const DIARIO_HOME = "https://diariodarepublica.pt/dr/home";

function diarioLinkOf(date: string): DiarioLinkViewModel {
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
function recolhaNoticeOf(recolhas: readonly RecolhaDate[]): RecolhaNoticeViewModel | null {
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

export const LoteTableViewModel = {
  /** The Portuguese text of the table that the discovery page draws. */
  fromDomain(list: LoteList): LoteTableViewModel {
    const recolha = recolhaNoticeOf(list.recolhas);

    return {
      count: formatCount(list.count),
      recolha,
      empty: list.count === 0 && recolha === null ? "Não há concursos para mostrar" : null,
      groups: list.groups.map((group) => ({
        fields: concursoFields(group),
        concursoId: group.concursoId,
        titulo: group.titulo,
        estado: estadoLabels[group.estado],
        alterado: group.alterado,
        prazo: prazoText(group.deadline),
        lotes: group.lotes.map((lote) => ({
          id: lote.id,
          numero: lote.numero,
          obra: lote.obra,
          categoria: LoteCategoriaViewModel.fromDomain(lote),
          valor: lote.valorCents === null ? EMPTY : formatEuros(lote.valorCents),
          distrito: lote.place.distrito ?? EMPTY,
          concelho: lote.place.concelho ?? EMPTY,
          freguesia: lote.place.freguesia ?? EMPTY,
          distancia: distanceText(lote),
          avisos: lote.warnings.map((warning) => warningLabels[warning]),
        })),
      })),
    };
  },
};
