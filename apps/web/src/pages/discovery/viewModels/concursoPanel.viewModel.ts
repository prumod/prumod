import {
  EMPTY,
  estadoLabels,
  lisbonDateTime,
  portugueseDate,
  type ConcursoDetail,
  type ConcursoOutcome,
} from "../../../shared/modules/discovery/discovery.js";
import type { CitableField } from "../modules/assistant/assistant.js";
import { LoteDisplayViewModel } from "./loteDisplay.viewModel.js";

export function httpsLinkOf(link: string | null) {
  if (link === null) return null;

  try {
    return new URL(link).protocol === "https:" ? link : null;
  } catch {
    return null;
  }
}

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
  readonly ligacao: string;
  readonly link: string | null;
};

export type ConcursoPanelViewModel = {
  readonly id: string;
  readonly titulo: string;
  readonly alterado: boolean;
  readonly facts: readonly ConcursoFactViewModel[];
  readonly anuncios: readonly ConcursoAnuncioRowViewModel[];
  readonly lotes: readonly LoteDisplayViewModel[];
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
      lotes: concurso.lotes.map((lote) =>
        LoteDisplayViewModel.fromDomain(lote, lote.prazoExecucaoDias),
      ),
    };
  },
};

export function concursoRefusalText(
  outcome: Extract<ConcursoOutcome, { outcome: "refused" }>,
): string {
  if (outcome.reason === "notFound") return "O concurso já não existe";

  return `O concurso está fora do raio de pesquisa de ${outcome.radiusKm} km`;
}
