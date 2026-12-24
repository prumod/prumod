import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { AnuncioRecord } from "./concurso.js";

export type ConcursoReadModel = {
  readonly id: string;
  readonly titulo: string;
  readonly entidade: string;
  readonly plataforma: string | null;
  readonly texto: string;
  readonly publicationDate: string;
  readonly deadline: Date | null;
  readonly alterado: boolean;
  readonly intencaoCancelamento: boolean;
  readonly lotesAlterados: boolean;
  readonly anuncios: readonly AnuncioRecord[];
};

export type ConcursoWithLotesReadModel = {
  readonly concurso: ConcursoReadModel;
  readonly lotes: readonly CandidateLoteReadModel[];
};
