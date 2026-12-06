import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";

/** One question about a lote: does it pass? */
export interface LoteFilter {
  admits(lote: CandidateLoteReadModel): boolean;
}
