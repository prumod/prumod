// The recolha module's public entry: the use case, its seams and their adapters.
export type { AnuncioRead, ParsedAnuncio, ParsedLote, PrintedLocal } from "./domain/anuncio";

export type {
  AnuncioSource,
  FeedItem,
  FeedListing,
} from "./infra/outgoing/anuncioSource/anuncio.source";

export { FeedUnavailable } from "./infra/outgoing/anuncioSource/anuncio.source";

export type { Clock } from "./domain/clock";

export { FixedClock, SystemClock } from "./domain/clock";

export { lisbonDate, lisbonWallTime } from "@prumod/shared/lisbon";

export type { Anuncio, AnuncioContext, Lote } from "./domain/Concurso.entity";

export { Concurso } from "./domain/Concurso.entity";

export type { EntidadeAdjudicanteReadModel } from "./domain/entidadeAdjudicante.readModel";

export { entidadeKey } from "./domain/entidadeAdjudicante";

export { CpvTable } from "./domain/cpvTable";

export { parseAnuncioText } from "./infra/outgoing/anuncioSource/anuncioText";

export type { ConcursoRepository } from "./repos/concurso/concurso.repository";

export type { RecolhaItemReadModel, RecolhaReadModel } from "./domain/recolha.readModel";

export type { RecolhaRepository } from "./repos/recolha/recolha.repository";

export type { RecolhaState } from "@prumod/shared/recolha";

export { recolhaState } from "@prumod/shared/recolha";

export type { WriteBatches } from "./domain/writeBatch.unitOfWork";

export { FixtureAnuncioSource } from "./infra/outgoing/anuncioSource/FixtureAnuncioSource";

export { DrizzleConcursoRepository } from "./repos/concurso/DrizzleConcursoRepository";

export type { DiarioDaRepublicaConfig } from "./infra/outgoing/anuncioSource/DiarioDaRepublicaSource";

export { DiarioDaRepublicaSource } from "./infra/outgoing/anuncioSource/DiarioDaRepublicaSource";

export { unappliedMigrations } from "./infra/outgoing/drizzle/unappliedMigrations";

export { DrizzleCpvTableStateRepository } from "./repos/cpvTableState/DrizzleCpvTableStateRepository";

export type { CpvTableStateRepository } from "./repos/cpvTableState/cpvTableState.repository";

export { InMemoryCpvTableStateRepositorySpy } from "./repos/cpvTableState/InMemoryCpvTableStateRepositorySpy";

export { DrizzleRecolhaRepository } from "./repos/recolha/DrizzleRecolhaRepository";

export { NeonWriteBatches } from "./infra/outgoing/writeBatch/NeonWriteBatches";

export { InMemoryConcursoRepositorySpy } from "./repos/concurso/InMemoryConcursoRepositorySpy";

export { InMemoryRecolhaRepositorySpy } from "./repos/recolha/InMemoryRecolhaRepositorySpy";

export { InMemoryWriteBatchesSpy } from "./infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";

export { CollectAnunciosUseCase } from "./useCases/collectAnuncios/collectAnuncios.useCase";

export { runRecolha } from "./useCases/collectAnuncios/runRecolha";

export { ReplayUnreadUseCase } from "./useCases/collectAnuncios/replayUnread.useCase";

export { runReplay } from "./useCases/collectAnuncios/runReplay";

export type { CollectionFailureReason } from "./domain/collectionFailed";

export { collectionFailedEvent, collectionFailureReasons } from "./domain/collectionFailed";
