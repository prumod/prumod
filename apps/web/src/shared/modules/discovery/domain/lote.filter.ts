import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";

export interface LoteFilter {
  admits(lote: CandidateLoteReadModel): boolean;
}
