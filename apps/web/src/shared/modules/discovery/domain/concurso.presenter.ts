import { lisbonDateTime } from "./lisbon.js";
import type { ConcursoDetail, ConcursoOutcome } from "./concurso.js";
import {
  categoriaName,
  distanceText,
  estadoLabels,
  formatEuros,
  warningLabels,
} from "./loteList.presenter.js";

const EMPTY = "—";

/** A stored anúncio link opens only when it is an https address; any other scheme is shown as text. */
export function httpsLinkOf(link: string | null) {
  if (link === null) return null;

  try {
    return new URL(link).protocol === "https:" ? link : null;
  } catch {
    return null;
  }
}

export type ConcursoFact = { readonly label: string; readonly value: string };

export type ConcursoAnuncioRow = {
  readonly tipo: "Anúncio" | "Alteração";
  readonly numero: string;
  readonly data: string;
  readonly motivo: string;
  readonly descricao: string;
  /** The Diário da República link, or «sem ligação» when the anúncio has none. */
  readonly ligacao: string;
  readonly link: string | null;
};

export type ConcursoLoteRow = {
  readonly numero: number;
  readonly obra: string;
  readonly categoria: string;
  readonly valor: string;
  readonly prazoExecucao: string;
  readonly distrito: string;
  readonly concelho: string;
  readonly freguesia: string;
  readonly distancia: string;
  readonly avisos: readonly string[];
};

/** The text of the consulta: the concurso's facts once, then its anúncios and its lotes. */
export type ConcursoPanel = {
  readonly titulo: string;
  readonly alterado: boolean;
  /** Entidade adjudicante, publicação, prazo de entrega, plataforma and estado, in that order. */
  readonly facts: readonly ConcursoFact[];
  readonly anuncios: readonly ConcursoAnuncioRow[];
  readonly lotes: readonly ConcursoLoteRow[];
};

/** «2026-12-02» → «02/12/2026». */
function portugueseDate(date: string) {
  const [year, month, day] = date.split("-");

  return `${day}/${month}/${year}`;
}

export function presentConcurso(concurso: ConcursoDetail): ConcursoPanel {
  return {
    titulo: concurso.titulo,
    alterado: concurso.alterado,
    facts: [
      { label: "Entidade adjudicante", value: concurso.entidade },
      { label: "Publicação", value: portugueseDate(concurso.publicationDate) },
      {
        label: "Prazo de entrega",
        value:
          concurso.deadline === null
            ? "consta da plataforma"
            : lisbonDateTime(new Date(concurso.deadline)),
      },
      { label: "Plataforma", value: concurso.plataforma ?? EMPTY },
      { label: "Estado", value: estadoLabels[concurso.estado] },
    ],
    anuncios: concurso.anuncios.map((anuncio) => ({
      tipo: anuncio.altera ? "Alteração" : "Anúncio",
      numero: anuncio.numero ?? EMPTY,
      data: portugueseDate(anuncio.publicationDate),
      motivo: anuncio.motivo ?? "",
      descricao: anuncio.descricaoAlteracoes ?? "",
      ligacao: anuncio.link ?? "sem ligação",
      link: httpsLinkOf(anuncio.link),
    })),
    lotes: concurso.lotes.map((lote) => ({
      numero: lote.numero,
      obra: lote.obra,
      categoria: categoriaName(lote.categoria),
      valor: lote.valorCents === null ? EMPTY : formatEuros(lote.valorCents),
      prazoExecucao: lote.prazoExecucaoDias === null ? EMPTY : `${lote.prazoExecucaoDias} dias`,
      distrito: lote.place.distrito ?? EMPTY,
      concelho: lote.place.concelho ?? EMPTY,
      freguesia: lote.place.freguesia ?? EMPTY,
      distancia: distanceText(lote),
      avisos: lote.warnings.map((warning) => warningLabels[warning]),
    })),
  };
}

/** The Portuguese text that says why a concurso does not open in the consulta. */
export function presentConcursoRefusal(
  outcome: Extract<ConcursoOutcome, { outcome: "refused" }>,
): string {
  if (outcome.reason === "notFound") return "O concurso já não existe";

  return `O concurso está fora do raio de pesquisa de ${outcome.radiusKm} km`;
}
