// The recolha module's public entry: the use case, its seams and their adapters.
export type { AnuncioRead, ParsedAnuncio, ParsedLote, PrintedLocal } from "./domain/anuncio";

export type {
  AnuncioSource,
  FeedItem,
  FeedListing,
} from "./infra/outgoing/anuncioSource/anuncio.source";

export { FeedUnavailable } from "./infra/outgoing/anuncioSource/anuncio.source";

export type { Clock } from "./domain/clock";

export { FixedClock, lisbonDate, lisbonWallTime, SystemClock } from "./domain/clock";

export type { Anuncio, Concurso, Lote } from "./domain/Concurso.entity";

export type { ConcursoRepository } from "./repos/concurso/concurso.repository";

export type { Recolha, RecolhaItem, RecolhaRepository } from "./repos/recolha/recolha.repository";

export type { RecolhaState } from "@prumod/shared/recolha";

export { recolhaState } from "@prumod/shared/recolha";

export type { WriteBatches } from "./domain/writeBatch";

export { FixtureAnuncioSource } from "./infra/outgoing/anuncioSource/FixtureAnuncioSource";

export { DrizzleConcursoRepository } from "./repos/concurso/DrizzleConcursoRepository";

export type { DiarioDaRepublicaConfig } from "./infra/outgoing/anuncioSource/DiarioDaRepublicaSource";

export { DiarioDaRepublicaSource } from "./infra/outgoing/anuncioSource/DiarioDaRepublicaSource";

export { unappliedMigrations } from "./infra/outgoing/drizzle/unappliedMigrations";

export { DrizzleRecolhaRepository } from "./repos/recolha/DrizzleRecolhaRepository";

export { NeonWriteBatches } from "./infra/outgoing/writeBatch/NeonWriteBatches";

export { InMemoryConcursoRepository } from "./repos/concurso/InMemoryConcursoRepository";

export { InMemoryRecolhaRepository } from "./repos/recolha/InMemoryRecolhaRepository";

export { InMemoryWriteBatches } from "./infra/outgoing/writeBatch/InMemoryWriteBatches";

export type { CollectionResult } from "./useCases/collectAnuncios/collectAnuncios.useCase";

export { CollectAnunciosUseCase } from "./useCases/collectAnuncios/collectAnuncios.useCase";

export { runRecolha } from "./useCases/collectAnuncios/runRecolha";

export type { CollectionFailureReason } from "./domain/collectionFailed.event";

export { collectionFailedEvent, collectionFailureReasons } from "./domain/collectionFailed.event";
