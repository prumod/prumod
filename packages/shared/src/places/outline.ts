/**
 * The simplified outline of Portugal's concelhos, from the same CAOP2025 edition as the catalogue:
 * one TopoJSON topology that `scripts/importCaop.ts` writes. It is a separate module and a separate
 * chunk, so a page that shows the map loads it when the map first opens, and not the catalogue.
 */
export function loadCaop2025Outline() {
  return import("./internal/caop2025.topo.json");
}
