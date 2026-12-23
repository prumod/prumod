import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { LoteFilter } from "./lote.filter.js";
import type { RadiusFilter } from "./RadiusFilter.js";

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
