import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { LoteFilter } from "./lote.filter.js";

/**
 * The concurso's entidade adjudicante among the chosen ones; none chosen applies no filter.
 */
export class EntidadeFilter implements LoteFilter {
  private readonly chosen: ReadonlySet<string>;

  constructor(entidadeIds: readonly string[]) {
    this.chosen = new Set(entidadeIds);
  }

  admits(lote: CandidateLoteReadModel): boolean {
    if (this.chosen.size === 0) return true;

    return this.chosen.has(lote.concurso.entidadeId);
  }
}
