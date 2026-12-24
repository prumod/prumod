import type { BoundingBox } from "../../domain/boundingBox.js";
import type {
  CandidateLoteReadModel,
  ComparisonLoteReadModel,
  PublicLoteReadModel,
} from "../../domain/candidateLote.readModel.js";
import type { ConcursoWithLotesReadModel } from "../../domain/concurso.readModel.js";
import type { ConcursoSummaryReadModel } from "../../domain/concursoSummary.readModel.js";
import type { DateRange } from "../../domain/discoverySearch.js";
import type { EntidadeReadModel } from "../../domain/entidade.readModel.js";
import type { NearestConcursos } from "../../domain/titleSearch.js";
import type { TitleMatchesReadModel } from "../../domain/titleMatches.readModel.js";

export type Narrowing = {
  readonly box: BoundingBox;
  readonly publicationDate: DateRange;
  readonly deadlineNotBefore: Date | null;
};

export interface LoteRepository {
  findCandidates(companyId: string, narrowing: Narrowing): Promise<CandidateLoteReadModel[]>;

  findLotes(companyId: string, ids: readonly string[]): Promise<ComparisonLoteReadModel[]>;

  findEntidades(ids: readonly string[]): Promise<EntidadeReadModel[]>;

  findByTitleWords(
    words: readonly string[],
    nearest: NearestConcursos,
  ): Promise<TitleMatchesReadModel>;

  findConcurso(companyId: string, concursoId: string): Promise<ConcursoWithLotesReadModel | null>;

  findConcursoSummaries(ids: readonly string[]): Promise<ConcursoSummaryReadModel[]>;

  findLote(loteId: string): Promise<PublicLoteReadModel | null>;
}
