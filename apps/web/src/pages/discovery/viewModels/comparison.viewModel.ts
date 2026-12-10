import {
  EMPTY,
  categoriaFilterLabel,
  distanceText,
  estadoLabels,
  formatEuros,
  lisbonDateTime,
  warningLabels,
  type ComparedLote,
  type ComparisonOutcome,
} from "../../../shared/modules/discovery/discovery.js";

export type ComparisonColumnViewModel = {
  readonly id: string;
  readonly titulo: string;
  readonly numero: number;
};

export type ComparisonCellViewModel = {
  readonly text: string;
  /** The reason to look twice at the cell (⚠), such as a valor the anúncio does not state; null for none (PRD rule 14). */
  readonly warning: string | null;
};

export type ComparisonRowViewModel = {
  readonly label: string;
  /** One cell per column, in the same order. */
  readonly cells: readonly ComparisonCellViewModel[];
};

const plain = (text: string): ComparisonCellViewModel => ({ text, warning: null });

/** The text of the comparison: one column per lote, one row per field the comparison shows (PRD story 23). */
export type ComparisonViewModel = {
  readonly columns: readonly ComparisonColumnViewModel[];
  readonly rows: readonly ComparisonRowViewModel[];
};

// «União das freguesias de», which the catalogue keeps in front of a freguesia's name.
const uniaoDeFreguesias = /^Uni(?:ão|ao) (?:das|de) freguesias (?:de|do|da|das|dos) /u;

/**
 * The place of a lote as the comparison names it. A «Todas» lote names its concelho, and a freguesia
 * names itself without «União das freguesias de» and with its concelho in brackets, such as
 * «Marrazes e Barosa (Leiria)».
 */
function placeOf(lote: ComparedLote): string {
  const { distrito, concelho, freguesia } = lote.place;

  switch (lote.placeKind) {
    case "freguesia":
      return `${(freguesia ?? EMPTY).replace(uniaoDeFreguesias, "")} (${concelho ?? EMPTY})`;
    case "todoConcelho":
      return `Concelho de ${concelho ?? EMPTY}`;
    case "freguesiaPorIdentificar":
      return `Freguesia por identificar de ${concelho ?? EMPTY}`;
    case "todoDistrito":
      return `Todo o distrito de ${distrito ?? EMPTY}`;
    case "todoPais":
      return "Todo o país";
    case "variosLocais":
      return warningLabels.variosLocais;
    case "localizacaoDesconhecida":
      return warningLabels.localizacaoDesconhecida;
  }
}

function localEDistanciaOf(lote: ComparedLote): string {
  return lote.distanceKm === null ? placeOf(lote) : `${placeOf(lote)}, ${distanceText(lote)}`;
}

/** The Portuguese text that says why a comparison does not open on the page (PRD story 23, rule 14). */
export function comparisonRefusalText(
  outcome: Extract<ComparisonOutcome, { outcome: "refused" }>,
): string {
  if (outcome.reason === "notFound") return "Um lote da comparação já não existe";

  return `Um lote da comparação está fora do raio de pesquisa de ${outcome.radiusKm} km`;
}

export const ComparisonViewModel = {
  fromDomain(lotes: readonly ComparedLote[]): ComparisonViewModel {
    return {
      columns: lotes.map((lote) => ({
        id: lote.id,
        titulo: lote.concurso.titulo,
        numero: lote.numero,
      })),
      rows: [
        { label: "Local e distância", cells: lotes.map((lote) => plain(localEDistanciaOf(lote))) },
        {
          label: "Categoria",
          cells: lotes.map((lote) => plain(categoriaFilterLabel(lote.categoria))),
        },
        {
          label: "Valor",
          cells: lotes.map((lote) =>
            lote.valorCents === null
              ? { text: EMPTY, warning: warningLabels.valorNaoIndicado }
              : plain(formatEuros(lote.valorCents)),
          ),
        },
        {
          label: "Execução",
          cells: lotes.map((lote) =>
            plain(lote.prazoExecucaoDias === null ? EMPTY : `${lote.prazoExecucaoDias} dias`),
          ),
        },
        {
          label: "Entrega",
          cells: lotes.map((lote) =>
            plain(
              lote.concurso.deadline === null
                ? "consta da plataforma"
                : lisbonDateTime(new Date(lote.concurso.deadline)),
            ),
          ),
        },
        {
          label: "Estado",
          cells: lotes.map((lote) => plain(estadoLabels[lote.concurso.estado])),
        },
        {
          label: "Plataforma",
          cells: lotes.map((lote) => plain(lote.concurso.plataforma ?? EMPTY)),
        },
      ],
    };
  },
};
