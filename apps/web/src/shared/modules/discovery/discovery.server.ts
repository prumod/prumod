// The discovery feature's server side: the Drizzle adapters of its repositories and its table.
export { DrizzleLoteRepository } from "./repos/lote/DrizzleLoteRepository.server.js";

export { DrizzleRecolhaRepository } from "./repos/recolha/DrizzleRecolhaRepository.server.js";

export { DrizzleLoteCategoriaRepository } from "./repos/loteCategoria/DrizzleLoteCategoriaRepository.server.js";

export { loteCategoriaManualTable } from "./infra/outgoing/drizzle/loteCategoriaManualTable.server.js";
