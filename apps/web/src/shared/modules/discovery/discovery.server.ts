// The discovery feature's server side: the Drizzle adapters of its repositories and its table, and
// the seed that writes collected rows (the tests' worlds, `bun run dev:db` and the demo deploy).
export { DrizzleLoteRepository } from "./repos/lote/DrizzleLoteRepository.server.js";

export { DrizzleRecolhaRepository } from "./repos/recolha/DrizzleRecolhaRepository.server.js";

export { DrizzleLoteCategoriaRepository } from "./repos/loteCategoria/DrizzleLoteCategoriaRepository.server.js";

export { loteCategoriaManualTable } from "./infra/outgoing/drizzle/loteCategoriaManualTable.server.js";

export type {
  AnuncioSeed,
  ConcursoSeed,
  DiscoveryRows,
  DiscoverySeed,
  LoteSeed,
  PlaceSeed,
  SeedIds,
} from "./infra/outgoing/seed/discoverySeed.js";

export { discoveryRowsOf } from "./infra/outgoing/seed/discoverySeed.js";

export { insertDiscoveryRows } from "./infra/outgoing/seed/insertDiscoveryRows.server.js";

export { localDiscoverySeed } from "./infra/outgoing/seed/localDiscoverySeed.js";

export {
  seedDiscoveryInto,
  seedLocalDiscovery,
  seedTargetOf,
  type SeedTarget,
} from "./infra/outgoing/seed/seedLocalDiscovery.server.js";
