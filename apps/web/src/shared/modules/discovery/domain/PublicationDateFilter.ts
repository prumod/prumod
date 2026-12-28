import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { DateRange } from "./discoverySearch.js";
import type { LoteFilter } from "./lote.filter.js";

export class PublicationDateFilter implements LoteFilter {
  private readonly active: boolean;

  constructor(private readonly range: DateRange) {
    this.active = range.from !== undefined || range.to !== undefined;
  }

  admits(lote: CandidateLoteReadModel) {
    if (!this.active) return true;

    const { from, to } = this.range;
    const date = lote.concurso.publicationDate;

    return (from === undefined || date >= from) && (to === undefined || date <= to);
  }
}
