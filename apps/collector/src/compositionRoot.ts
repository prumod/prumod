import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import {
  CollectAnunciosUseCase,
  DiarioDaRepublicaSource,
  CpvTable,
  DrizzleConcursoRepository,
  DrizzleCpvTableStateRepository,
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
        // The job has 30 minutes. The feed takes at most 13 (three 60 s attempts, two 5 min
        // waits). A PDF answers in about a second; one that keeps failing takes at most 66 s
        // (three 20 s attempts, 2 s and 4 s waits), or 120 s when a Retry-After asks for the
        // longest waits, 30 s each. A job stopped by its timeout reads «falhou» and the next
        // hour's run goes on from the items already stored.
        pdfAttempts: 3,
        pdfRetryDelayMs: 2_000,
        pdfPauseMs: 500,
        pdfTimeoutMs: 20_000,
        maxFeedBytes: 5_000_000,
        maxPdfBytes: 20_000_000,
      }),
      concursos: new DrizzleConcursoRepository(db),
      recolhas: new DrizzleRecolhaRepository(db),
      batches: new NeonWriteBatches(db),
      cpvState: new DrizzleCpvTableStateRepository(db),
      places: PlaceCatalogue.caop2025(),
      cpvTable: CpvTable.current(),
      clock,
      newId: randomUUID,
    }),
  };
}
