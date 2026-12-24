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
  ReplayUnreadUseCase,
  unappliedMigrations,
} from "./modules/recolha/recolha";
import type { Clock } from "./modules/recolha/recolha";

export type CollectorConfig = {
  readonly databaseUrl: string;
  readonly feedUrl: string;
  readonly feedRetryDelayMs: number;
  readonly migrationsFolder: string;
};

export function composeCollector(config: CollectorConfig, clock: Clock) {
  const db = createDb({ DATABASE_URL: config.databaseUrl }, { queryTimeoutMs: 60_000 });

  const batches = new NeonWriteBatches(db);
  const concursos = new DrizzleConcursoRepository(db);
  const recolhas = new DrizzleRecolhaRepository(db);
  const places = PlaceCatalogue.caop2025();
  const cpvTable = CpvTable.current();

  const source = new DiarioDaRepublicaSource(db, clock, {
    feedUrl: config.feedUrl,
    feedAttempts: 3,
    retryDelayMs: config.feedRetryDelayMs,
    requestTimeoutMs: 60_000,
    pdfAttempts: 3,
    pdfRetryDelayMs: 2_000,
    pdfPauseMs: 500,
    pdfTimeoutMs: 20_000,
    maxFeedBytes: 5_000_000,
    maxPdfBytes: 20_000_000,
  });

  return {
    unappliedMigrations: () => unappliedMigrations(db, config.migrationsFolder),
    collect: new CollectAnunciosUseCase({
      source,
      concursos,
      recolhas,
      batches,
      cpvState: new DrizzleCpvTableStateRepository(db),
      places,
      cpvTable,
      clock,
      newId: randomUUID,
    }),
    replay: new ReplayUnreadUseCase({
      source,
      concursos,
      recolhas,
      batches,
      places,
      cpvTable,
      clock,
      newId: randomUUID,
    }),
  };
}
