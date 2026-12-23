import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { DateRange } from "./discoverySearch.js";
import { lisbonDate } from "./lisbon.js";
import type { LoteFilter } from "./lote.filter.js";

export class DeadlineFilter implements LoteFilter {
  constructor(private readonly range: DateRange) {}

  admits(lote: CandidateLoteReadModel) {
    const { deadline } = lote.concurso;

    if (deadline === null) return true;

    const { from, to } = this.range;
    const day = lisbonDate(deadline);

    return (from === undefined || day >= from) && (to === undefined || day <= to);
  }
}
