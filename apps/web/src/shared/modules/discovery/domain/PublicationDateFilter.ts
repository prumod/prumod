import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { DateRange } from "./discoverySearch.js";
import type { LoteFilter } from "./lote.filter.js";

export class PublicationDateFilter implements LoteFilter {
  constructor(private readonly range: DateRange) {}

  admits(lote: CandidateLoteReadModel) {
    const { from, to } = this.range;
    const date = lote.concurso.publicationDate;

    return (from === undefined || date >= from) && (to === undefined || date <= to);
  }
}
