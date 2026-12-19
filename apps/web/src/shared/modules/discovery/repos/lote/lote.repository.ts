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

/** What the database may narrow by: a loose bound, never a decision (design #195). */
export type Narrowing = {
  readonly box: BoundingBox;
  /** Lisbon dates, widened by one day: a concurso published outside it can never be listed. */
  readonly publicationDate: DateRange;
  /**
   * Set when «Prazo terminado» is off: a concurso whose prazo ended before this instant, with no
   * intenção de cancelamento, can never be listed. A concurso without a prazo always stays.
   */
  readonly deadlineNotBefore: Date | null;
};

export interface LoteRepository {
  /**
   * Return every lote of each concurso that passes the date bounds and has at least one
   * lote inside the box or without a point. This includes siblings outside the box.
   * The listing decides which candidates qualify. The repository may return extra concursos.
   * Each lote carries only the viewing company's manual categoria.
   */
  findCandidates(companyId: string, narrowing: Narrowing): Promise<CandidateLoteReadModel[]>;

  /**
   * The lotes with these ids, in no particular order; ids matching no lote are omitted. Each lote
   * carries the manual categoria of this company, never another company's.
   */
  findLotes(companyId: string, ids: readonly string[]): Promise<ComparisonLoteReadModel[]>;

  /** The known entidades among these ids; ids matching no entidade are omitted. */
  findEntidades(ids: readonly string[]): Promise<EntidadeReadModel[]>;

  /**
   * The lotes of the `nearest.limit` concursos whose title holds all of these words, in any order
   * and ignoring case and accents (`nameWords` makes them). A concurso inside the radius ranks
   * before one outside it, and within each kind by its nearest lote with a point, a concurso with
   * none last, so a search never reads more than `limit` concursos, however many match. Of each
   * concurso it reads the `lotesPerConcurso` lotes with a point nearest to `nearest.to` and one
   * lote per place without one, so the radius test and the distance of the concurso are those of
   * all its lotes; `omittedLotes` counts the lotes it left out. No words find nothing. The lotes
   * are public: they carry no company's categoria, so a lote outside the radius never has company
   * data.
   */
  findByTitleWords(
    words: readonly string[],
    nearest: NearestConcursos,
  ): Promise<TitleMatchesReadModel>;

  /**
   * The concurso and every one of its lotes, with this company's manual categorias, or null when
   * no concurso has this id.
   */
  findConcurso(companyId: string, concursoId: string): Promise<ConcursoWithLotesReadModel | null>;

  /**
   * The concursos with these ids, each with its título, its anúncios and its lotes' places, and
   * nothing else of the concurso: no texto, entidade or plataforma. Ids matching no concurso are
   * omitted. It reads all of them in one batch, so a read of many concursos is one round trip.
   */
  findConcursoSummaries(ids: readonly string[]): Promise<ConcursoSummaryReadModel[]>;

  /**
   * The public lote with this id, or null when none has it. It carries no company's categoria, so
   * a caller can decide the radius before it reads any company data.
   */
  findLote(loteId: string): Promise<PublicLoteReadModel | null>;
}
