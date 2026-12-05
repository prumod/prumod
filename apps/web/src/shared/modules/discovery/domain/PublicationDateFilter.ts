import type { CandidateLote } from "./candidateLote.js";
import type { DateRange } from "./discoverySearch.js";
import type { LoteFilter } from "./lote.filter.js";

/** The concurso's publication date, Lisbon, inside a range whose ends are optional and included. */
export class PublicationDateFilter implements LoteFilter {
  constructor(private readonly range: DateRange) {}

  admits(lote: CandidateLote) {
    const { from, to } = this.range;
    const date = lote.concurso.publicationDate;

    return (from === undefined || date >= from) && (to === undefined || date <= to);
  }
}
