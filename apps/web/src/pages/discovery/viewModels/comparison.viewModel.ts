import {
  EMPTY,
  categoriaFilterLabel,
  distanceText,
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

export type ComparisonRowViewModel = {
  readonly label: string;
  /** One cell per column, in the same order. */
  readonly cells: readonly string[];
};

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
        { label: "Local e distância", cells: lotes.map(localEDistanciaOf) },
        { label: "Categoria", cells: lotes.map((lote) => categoriaFilterLabel(lote.categoria)) },
        {
          label: "Valor",
          cells: lotes.map((lote) =>
            lote.valorCents === null ? EMPTY : formatEuros(lote.valorCents),
          ),
        },
        {
          label: "Execução",
          cells: lotes.map((lote) =>
            lote.prazoExecucaoDias === null ? EMPTY : `${lote.prazoExecucaoDias} dias`,
          ),
        },
        {
          label: "Entrega",
          cells: lotes.map((lote) =>
            lote.concurso.deadline === null
              ? "consta da plataforma"
              : lisbonDateTime(new Date(lote.concurso.deadline)),
          ),
        },
        {
          label: "Plataforma",
          cells: lotes.map((lote) => lote.concurso.plataforma ?? EMPTY),
        },
      ],
    };
  },
};
