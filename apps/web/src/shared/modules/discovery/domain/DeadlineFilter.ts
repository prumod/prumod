import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { DateRange } from "./discoverySearch.js";
import { lisbonDate } from "@prumod/shared/lisbon";
import type { LoteFilter } from "./lote.filter.js";

/**
 * The concurso's prazo de entrega, by its Lisbon day, inside a range whose ends are optional and
 * included. A concurso whose anúncio gives no prazo is never hidden by it.
 */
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
