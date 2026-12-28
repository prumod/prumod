import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { DateRange } from "./discoverySearch.js";
import { lisbonDate } from "./lisbon.js";
import type { LoteFilter } from "./lote.filter.js";

export class DeadlineFilter implements LoteFilter {
  private readonly active: boolean;
  private readonly dayByTimestamp: Map<number, string> | undefined;

  constructor(private readonly range: DateRange) {
    this.active = range.from !== undefined || range.to !== undefined;
    this.dayByTimestamp = this.active ? new Map() : undefined;
  }

  admits(lote: CandidateLoteReadModel) {
    if (!this.active) return true;

    const { deadline } = lote.concurso;

    if (deadline === null) return true;

    const timestamp = deadline.getTime();
    let day = this.dayByTimestamp?.get(timestamp);

    if (day === undefined) {
      day = lisbonDate(deadline);
      this.dayByTimestamp?.set(timestamp, day);
    }

    const { from, to } = this.range;

    return (from === undefined || day >= from) && (to === undefined || day <= to);
  }
}
