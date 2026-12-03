import type { BoundingBox } from "../../domain/boundingBox.js";
import type { CandidateLote } from "../../domain/candidateLote.js";

/** What the database may narrow by: a loose bound, never a decision (design #195). */
export type Narrowing = { readonly box: BoundingBox };

export interface LoteRepository {
  /**
   * The lotes that may be inside the radius: every lote with a point inside the box, and every
   * lote without a point. It may return more, never fewer; the listing decides.
   */
  findCandidates(narrowing: Narrowing): Promise<CandidateLote[]>;
}
