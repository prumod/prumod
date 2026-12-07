import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { AnuncioRecord } from "./concurso.js";

/** A concurso as the repository reads it for the consulta: its own fields, not its lotes. */
export type ConcursoReadModel = {
  readonly id: string;
  readonly titulo: string;
  readonly entidade: string;
  /** Null is «a plataforma não indicada». */
  readonly plataforma: string | null;
  /** The current anúncio's text without section 28. */
  readonly texto: string;
  /** YYYY-MM-DD, Lisbon: the first anúncio's date. */
  readonly publicationDate: string;
  /** Null is «Prazo de entrega não indicado no anúncio». */
  readonly deadline: Date | null;
  readonly alterado: boolean;
  readonly intencaoCancelamento: boolean;
  readonly lotesAlterados: boolean;
  /** Oldest first. */
  readonly anuncios: readonly AnuncioRecord[];
};

/** A concurso with all its lotes, unnarrowed: the consulta decides by the radius alone. */
export type ConcursoWithLotesReadModel = {
  readonly concurso: ConcursoReadModel;
  readonly lotes: readonly CandidateLoteReadModel[];
};
