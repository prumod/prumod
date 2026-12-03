// The recolha module's public entry: the use case, its seams and their adapters.
export type { AnuncioRead, ParsedAnuncio, ParsedLote, PrintedLocal } from "./domain/anuncio";

export type { AnuncioSource, FeedItem, FeedListing } from "./domain/anuncio.source";

export { FeedUnavailable } from "./domain/anuncio.source";

export type { Clock } from "./domain/clock";

export { FixedClock, lisbonDate, lisbonWallTime, SystemClock } from "./domain/clock";

export type { Anuncio, Concurso, Lote } from "./domain/concurso.entity";

export type { ConcursoRepository } from "./domain/concurso.repository";

export type { Recolha, RecolhaItem, RecolhaRepository } from "./domain/recolha.repository";

export type { RecolhaState } from "@prumod/shared/recolha";

export { recolhaState } from "@prumod/shared/recolha";

export type { WriteBatches } from "./domain/writeBatch";

export { FixtureAnuncioSource } from "./infra/anuncio.source.fake";

export { DrizzleConcursoRepository } from "./infra/concurso.repository.server";

export type { DiarioDaRepublicaConfig } from "./infra/diarioDaRepublica.source";

export { DiarioDaRepublicaSource } from "./infra/diarioDaRepublica.source";

export { unappliedMigrations } from "./infra/migrationJournal.server";

export { DrizzleRecolhaRepository } from "./infra/recolha.repository.server";

export { NeonWriteBatches } from "./infra/writeBatch.server";

export { InMemoryConcursoRepository } from "./infra/concurso.repository.fake";

export { InMemoryRecolhaRepository } from "./infra/recolha.repository.fake";

export { InMemoryWriteBatches } from "./infra/writeBatch.fake";

export type { CollectionResult } from "./useCases/collectAnuncios/collectAnuncios.useCase";

export { CollectAnunciosUseCase } from "./useCases/collectAnuncios/collectAnuncios.useCase";

export { runRecolha } from "./useCases/collectAnuncios/runRecolha";

export type { CollectionFailureReason } from "./domain/collectionFailed.event";

export { collectionFailedEvent, collectionFailureReasons } from "./domain/collectionFailed.event";
