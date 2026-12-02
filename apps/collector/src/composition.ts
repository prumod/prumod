import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import {
  CollectAnunciosUseCase,
  DiarioDaRepublicaSource,
  DrizzleConcursoRepository,
  DrizzleRecolhaRepository,
  NeonWriteBatches,
  unappliedMigrations,
} from "./modules/recolha/recolha";
import type { Clock } from "./modules/recolha/recolha";

export type CollectorConfig = {
  /** The collector role's Neon URL. */
  readonly databaseUrl: string;
  readonly feedUrl: string;
  readonly feedRetryDelayMs: number;
  /** The checkout's packages/db/migrations, for the schemaBehind check. */
  readonly migrationsFolder: string;
};

/** Builds the collector once at start: the real database and the Diário da República. */
export function composeCollector(config: CollectorConfig, clock: Clock) {
  const db = createDb({ DATABASE_URL: config.databaseUrl });

  return {
    unappliedMigrations: () => unappliedMigrations(db, config.migrationsFolder),
    collect: new CollectAnunciosUseCase({
      source: new DiarioDaRepublicaSource(db, clock, {
        feedUrl: config.feedUrl,
        feedAttempts: 3,
        retryDelayMs: config.feedRetryDelayMs,
        requestTimeoutMs: 60_000,
      }),
      concursos: new DrizzleConcursoRepository(db),
      recolhas: new DrizzleRecolhaRepository(db),
      batches: new NeonWriteBatches(db),
      places: PlaceCatalogue.caop2025(),
      clock,
      newId: randomUUID,
    }),
  };
}
