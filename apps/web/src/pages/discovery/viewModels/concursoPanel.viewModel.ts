import {
  EMPTY,
  distanceText,
  estadoLabels,
  formatEuros,
  lisbonDateTime,
  portugueseDate,
  warningLabels,
  type ConcursoDetail,
  type ConcursoOutcome,
} from "../../../shared/modules/discovery/discovery.js";
import type { CitableField } from "../modules/assistant/assistant.js";
import { LoteCategoriaViewModel } from "./loteCategoria.viewModel.js";

/** A stored anúncio link opens only when it is an https address; any other scheme is shown as text. */
export function httpsLinkOf(link: string | null) {
  if (link === null) return null;

  try {
    return new URL(link).protocol === "https:" ? link : null;
  } catch {
    return null;
  }
}

/** A fact of the concurso; the entidade and the plataforma can be cited. */
export type ConcursoFactViewModel = {
  readonly label: string;
  readonly value: string;
  readonly citable: CitableField | null;
};

export type ConcursoAnuncioRowViewModel = {
  readonly id: string;
  readonly tipo: "Anúncio" | "Alteração";
  readonly numero: string;
  readonly data: string;
  readonly motivo: string;
  readonly descricao: string;
  /** The Diário da República link, or «sem ligação» when the anúncio has none. */
  readonly ligacao: string;
  readonly link: string | null;
};

export type ConcursoLoteRowViewModel = {
  readonly id: string;
  readonly numero: number;
  readonly obra: string;
  readonly categoria: LoteCategoriaViewModel;
  readonly valor: string;
  readonly prazoExecucao: string;
  readonly distrito: string;
  readonly concelho: string;
  readonly freguesia: string;
  readonly distancia: string;
  readonly avisos: readonly string[];
};

/** The text of the consulta: the concurso's facts once, then its anúncios and its lotes. */
export type ConcursoPanelViewModel = {
  readonly id: string;
  readonly titulo: string;
  readonly alterado: boolean;
  /** Entidade adjudicante, publicação, prazo de entrega, plataforma and estado, in that order. */
  readonly facts: readonly ConcursoFactViewModel[];
  readonly anuncios: readonly ConcursoAnuncioRowViewModel[];
  readonly lotes: readonly ConcursoLoteRowViewModel[];
};

export const ConcursoPanelViewModel = {
  fromDomain(concurso: ConcursoDetail): ConcursoPanelViewModel {
    return {
      id: concurso.id,
      titulo: concurso.titulo,
      alterado: concurso.alterado,
      facts: [
        { label: "Entidade adjudicante", value: concurso.entidade, citable: "entidade" },
        {
          label: "Publicação",
          value: portugueseDate(concurso.publicationDate),
          citable: null,
        },
        {
          label: "Prazo de entrega",
          value:
            concurso.deadline === null
              ? "consta da plataforma"
              : lisbonDateTime(new Date(concurso.deadline)),
          citable: null,
        },
        {
          label: "Plataforma",
          value: concurso.plataforma ?? EMPTY,
          // The «—» placeholder is not data of the concurso, so there is nothing to cite.
          citable: concurso.plataforma === null ? null : "plataforma",
        },
        { label: "Estado", value: estadoLabels[concurso.estado], citable: null },
      ],
      anuncios: concurso.anuncios.map((anuncio) => ({
        id: anuncio.id,
        tipo: anuncio.altera ? "Alteração" : "Anúncio",
        numero: anuncio.numero ?? EMPTY,
        data: portugueseDate(anuncio.publicationDate),
        motivo: anuncio.motivo ?? "",
        descricao: anuncio.descricaoAlteracoes ?? "",
        ligacao: anuncio.link ?? "sem ligação",
        link: httpsLinkOf(anuncio.link),
      })),
      lotes: concurso.lotes.map((lote) => ({
        id: lote.id,
        numero: lote.numero,
        obra: lote.obra,
        categoria: LoteCategoriaViewModel.fromDomain(lote),
        valor: lote.valorCents === null ? EMPTY : formatEuros(lote.valorCents),
        prazoExecucao: lote.prazoExecucaoDias === null ? EMPTY : `${lote.prazoExecucaoDias} dias`,
        distrito: lote.place.distrito ?? EMPTY,
        concelho: lote.place.concelho ?? EMPTY,
        freguesia: lote.place.freguesia ?? EMPTY,
        distancia: distanceText(lote),
        avisos: lote.warnings.map((warning) => warningLabels[warning]),
      })),
    };
  },
};

/** The Portuguese text that says why a concurso does not open in the consulta. */
export function concursoRefusalText(
  outcome: Extract<ConcursoOutcome, { outcome: "refused" }>,
): string {
  if (outcome.reason === "notFound") return "O concurso já não existe";

  return `O concurso está fora do raio de pesquisa de ${outcome.radiusKm} km`;
}
