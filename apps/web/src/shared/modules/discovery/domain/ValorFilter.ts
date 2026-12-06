import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { ValorRange } from "./discoverySearch.js";
import type { LoteFilter } from "./lote.filter.js";

/** True when both ends are given and the minimum is above the maximum (so the filter does not apply). */
export function isValorInverted(range: ValorRange): boolean {
  return range.min !== undefined && range.max !== undefined && range.min > range.max;
}

/**
 * The lote's announced value (Preço base s/IVA, in whole euros) inside a range whose ends are
 * optional and included. When min > max, the filter does not apply. A lote without a value is
 * never hidden by it.
 */
export class ValorFilter implements LoteFilter {
  private readonly minCents: number | undefined;
  private readonly maxCents: number | undefined;
  readonly applied: boolean;

  constructor(range: ValorRange) {
    const hasBound = range.min !== undefined || range.max !== undefined;

    this.applied = hasBound && !isValorInverted(range);
    this.minCents = this.applied && range.min !== undefined ? range.min * 100 : undefined;
    this.maxCents = this.applied && range.max !== undefined ? range.max * 100 : undefined;
  }

  admits(lote: CandidateLoteReadModel): boolean {
    if (!this.applied || lote.valorCents === null) return true;

    return (
      (this.minCents === undefined || lote.valorCents >= this.minCents) &&
      (this.maxCents === undefined || lote.valorCents <= this.maxCents)
    );
  }
}
