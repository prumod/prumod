import type { BoundingBox } from "../../domain/boundingBox.js";
import type { CandidateLote } from "../../domain/candidateLote.js";
import type { ConcursoRecord } from "../../domain/concurso.js";
import type { DateRange } from "../../domain/discoverySearch.js";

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

/** A concurso with all its lotes, unnarrowed: the consulta decides by the radius alone. */
export type ConcursoFind = {
  readonly concurso: ConcursoRecord;
  readonly lotes: readonly CandidateLote[];
};

export interface LoteRepository {
  /**
   * The lotes that may be inside the radius: every lote with a point inside the box, and every
   * lote without a point. It may return more, never fewer; the listing decides.
   */
  findCandidates(narrowing: Narrowing): Promise<CandidateLote[]>;

  /** The concurso and every one of its lotes, or null when no concurso has this id. */
  findConcurso(concursoId: string): Promise<ConcursoFind | null>;
}
