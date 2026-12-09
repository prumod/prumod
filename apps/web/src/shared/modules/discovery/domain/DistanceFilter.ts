import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { LoteFilter } from "./lote.filter.js";
import type { RadiusFilter } from "./RadiusFilter.js";

/**
 * The person's km filter, which the radius caps. The distance is the whole km the list shows. A
 * lote with no point (a whole distrito or país, or an unknown place) is never hidden by it.
 */
export class DistanceFilter implements LoteFilter {
  constructor(
    private readonly radius: Pick<RadiusFilter, "distanceKmOf">,
    private readonly km: number,
  ) {}

  admits(lote: CandidateLoteReadModel) {
    const distance = this.radius.distanceKmOf(lote);

    return distance === null || distance <= this.km;
  }
}
