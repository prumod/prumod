import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { LoteFilter } from "./lote.filter.js";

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
