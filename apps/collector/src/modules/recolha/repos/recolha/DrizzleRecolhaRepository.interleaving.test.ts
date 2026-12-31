import { randomUUID } from "node:crypto";
import { createDb, type Database } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../tests/support/disposableDatabase";
import { FixedClock } from "../../domain/clock";
import { CpvTable } from "../../domain/cpvTable";
import { FixtureAnuncioSource } from "../../infra/outgoing/anuncioSource/FixtureAnuncioSource";
import { NeonWriteBatches } from "../../infra/outgoing/writeBatch/NeonWriteBatches";
import { CollectAnunciosUseCase } from "../../useCases/collectAnuncios/collectAnuncios.useCase";
import { ReplayUnreadUseCase } from "../../useCases/collectAnuncios/replayUnread.useCase";
import { DrizzleConcursoRepository } from "../concurso/DrizzleConcursoRepository";
import { DrizzleCpvTableStateRepository } from "../cpvTableState/DrizzleCpvTableStateRepository";
import { DrizzleRecolhaRepository } from "./DrizzleRecolhaRepository";

const today = "2026-12-02";
const yesterday = "2026-12-01";
const earlier = new Date("2026-12-02T08:25:00Z");
const started = new Date("2026-12-02T10:25:00Z");
const concurrent = new Date("2026-12-02T10:30:00Z");

describe("a write that lands between the read and the write of a recolha run", () => {
  let database: DisposableDatabase;
  let db: Database;
  let recolhas: DrizzleRecolhaRepository;
  let batches: NeonWriteBatches;

  beforeEach(async () => {
    database = await createDisposableDatabase();
    db = createDb({ DATABASE_URL: database.urlAs("cairn_collector") });
    recolhas = new DrizzleRecolhaRepository(db);
    batches = new NeonWriteBatches(db);
  });

  afterEach(async () => {
    await database.close();
  });

  function dependencies(publicationDate: string) {
    return {
      source: new FixtureAnuncioSource(publicationDate),
      concursos: new DrizzleConcursoRepository(db),
      recolhas,
      batches,
      places: PlaceCatalogue.caop2025(),
      cpvTable: CpvTable.current(),
      clock: new FixedClock(started),
      newId: randomUUID,
    };
  }

  function collecting(publicationDate: string) {
    return new CollectAnunciosUseCase({
      ...dependencies(publicationDate),
      cpvState: new DrizzleCpvTableStateRepository(db),
    });
  }

  async function seed(publicationDate: string, lastOutcome: "ok" | "failed", count = 0) {
    await database.admin.query(
      `INSERT INTO recolha (publication_date, last_outcome, last_run_at, empreitada_anuncios)
       VALUES ($1, $2, $3, $4)`,
      [publicationDate, lastOutcome, earlier, count],
    );
  }

  async function anotherRunRecords(publicationDate: string, lastOutcome: "ok" | "failed") {
    await database.admin.query(
      "UPDATE recolha SET last_outcome = $2, last_run_at = $3 WHERE publication_date = $1",
      [publicationDate, lastOutcome, concurrent],
    );
  }

  async function whenItCounts(write: () => Promise<void>) {
    const count = recolhas.countItems.bind(recolhas);

    vi.spyOn(recolhas, "countItems").mockImplementationOnce(async (date, status) => {
      const read = await count(date, status);

      await write();

      return read;
    });
  }

  it("keeps the outcome a collection recorded while a replay refreshed the count", async () => {
    await seed(today, "ok", 1);
    await whenItCounts(() => anotherRunRecords(today, "failed"));

    await new ReplayUnreadUseCase(dependencies(today)).execute();

    expect(await recolhas.find(today)).toMatchObject({
      lastOutcome: "failed",
      lastRunAt: concurrent,
      empreitadaAnuncios: 0,
    });
  });

  it("drops the result of a run whose date a later run took", async () => {
    await whenItCounts(() => anotherRunRecords(today, "failed"));

    await collecting(today).execute();

    expect(await recolhas.find(today)).toMatchObject({
      lastOutcome: "failed",
      lastRunAt: concurrent,
    });
  });

  it("restores today's earlier result only while its own mark is still there", async () => {
    await seed(today, "ok");
    const find = recolhas.find.bind(recolhas);
    const source = new FixtureAnuncioSource(yesterday);
    const list = source.listToday.bind(source);

    vi.spyOn(source, "listToday").mockImplementationOnce(async () => {
      const listing = await list();

      await anotherRunRecords(today, "failed");

      return listing;
    });

    await new CollectAnunciosUseCase({
      ...dependencies(yesterday),
      source,
      cpvState: new DrizzleCpvTableStateRepository(db),
    }).execute();

    expect(await find(today)).toMatchObject({ lastOutcome: "failed", lastRunAt: concurrent });
  });

  it("does not let an earlier run take back a date a later run holds", async () => {
    await seed(today, "ok");
    const holder = await database.admin.connect();

    try {
      await holder.query("BEGIN");
      await holder.query(
        "UPDATE recolha SET last_outcome = 'ok', last_run_at = $2 WHERE publication_date = $1",
        [today, concurrent],
      );

      const batch = batches.open();

      recolhas.start(today, started, batch);
      const committed = batch.commit();

      await vi.waitFor(
        async () => {
          const waiting = await database.admin.query(
            "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
          );

          expect(waiting.rowCount).toBe(1);
        },
        { timeout: 10_000 },
      );
      await holder.query("COMMIT");
      await committed;
    } finally {
      await holder.query("ROLLBACK").catch(() => undefined);
      holder.release();
    }

    expect(await recolhas.find(today)).toMatchObject({ lastOutcome: "ok", lastRunAt: concurrent });
  });
});
