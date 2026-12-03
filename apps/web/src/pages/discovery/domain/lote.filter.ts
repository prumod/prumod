import type { CandidateLote } from "./candidateLote.js";

/** One question about a lote: does it pass? */
export interface LoteFilter {
  admits(lote: CandidateLote): boolean;
}
