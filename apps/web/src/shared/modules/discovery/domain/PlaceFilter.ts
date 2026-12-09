import type { PlaceCatalogue } from "@prumod/shared/places";
import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { LoteFilter } from "./lote.filter.js";

/**
 * The place filter: a lote passes when its place, or a place above it, is chosen. A lote with no
 * place («Vários locais», «Localização desconhecida») is never hidden by it, and no choice applies
 * no filter.
 */
export class PlaceFilter implements LoteFilter {
  private readonly chosen: ReadonlySet<string>;

  constructor(
    placeIds: readonly string[],
    private readonly places: Pick<PlaceCatalogue, "parentsOf">,
  ) {
    this.chosen = new Set(placeIds);
  }

  admits(lote: CandidateLoteReadModel) {
    if (this.chosen.size === 0 || lote.placeId === null) return true;

    if (this.chosen.has(lote.placeId)) return true;

    return this.places.parentsOf(lote.placeId).some((place) => this.chosen.has(place.id));
  }
}
