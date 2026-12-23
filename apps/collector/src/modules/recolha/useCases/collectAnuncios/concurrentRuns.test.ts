import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { empreitada, idIncmOf } from "../../../../../tests/support/anuncios";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../tests/support/disposableDatabase";
import { usePatientNeonFetch } from "../../../../../tests/support/patientNeonFetch";
import { FixedClock } from "../../domain/clock";
import { CpvTable } from "../../domain/cpvTable";
import { FixtureAnuncioSource } from "../../infra/outgoing/anuncioSource/FixtureAnuncioSource";
import type { AnuncioRead } from "../../domain/anuncio";
import { NeonWriteBatches } from "../../infra/outgoing/writeBatch/NeonWriteBatches";
import { DrizzleConcursoRepository } from "../../repos/concurso/DrizzleConcursoRepository";
import { DrizzleRecolhaRepository } from "../../repos/recolha/DrizzleRecolhaRepository";
import { AnuncioStore } from "./anuncioStore";
import { ReplayUnreadUseCase } from "./replayUnread.useCase";

// Runs that overlap: the workflows take turns, but a run started outside them can meet another.
// Only PostgreSQL decides these interleavings, so the in-memory adapters have no counterpart; what
// they share with the Drizzle ones is in the contract tests.

const RUNS = 50;
const day = "2026-12-01";
const morning = new Date("2026-12-01T10:00:00Z");
const noon = new Date("2026-12-01T12:00:00Z");
const everyRun = Array.from({ length: RUNS }, (_, index) => index);

usePatientNeonFetch();

describe("50 collector runs at the same time", { timeout: 120_000 }, () => {
  let database: DisposableDatabase;
  let concursos: DrizzleConcursoRepository;
  let recolhas: DrizzleRecolhaRepository;
  let batches: NeonWriteBatches;

  beforeEach(async () => {
    database = await createDisposableDatabase();

    const db = createDb({ DATABASE_URL: database.urlAs("cairn_collector") });

    concursos = new DrizzleConcursoRepository(db);
    recolhas = new DrizzleRecolhaRepository(db);
    batches = new NeonWriteBatches(db);

    await database.admin.query(
      `INSERT INTO recolha (publication_date, last_outcome, last_run_at, empreitada_anuncios)
       VALUES ($1, 'ok', $2, 0)`,
      [day, morning],
    );
  });

  afterEach(async () => {
    await database.close();
  });

  function dependencies() {
    return {
      concursos,
      recolhas,
      batches,
      places: PlaceCatalogue.caop2025(),
      cpvTable: CpvTable.current(),
      clock: new FixedClock(noon),
      newId: randomUUID,
    };
  }

  function replayReading(numero: string, read: AnuncioRead) {
    const source = new FixtureAnuncioSource(day);

    source.publish(idIncmOf(numero), read);

    return new ReplayUnreadUseCase({ ...dependencies(), source });
  }

  function itemOf(numero: string) {
    const identificacao = idIncmOf(numero);

    return {
      identificacao,
      publicationDate: day,
      link: `https://files.diariodarepublica.pt/cp_hora/fixture/${identificacao}.pdf`,
    };
  }

  async function leaveUnread(numero: string) {
    const { identificacao, link } = itemOf(numero);

    await database.admin.query(
      `INSERT INTO recolha_item (fonte, identificacao, publication_date, link, status, attempts,
                                 last_error, first_seen_at, last_attempt_at)
       VALUES ('dr', $1, $2, $3, 'porLer', 1, 'noLotes', $4, $4)`,
      [identificacao, day, link, morning],
    );
  }

  it("counts every attempt at one item", async () => {
    await leaveUnread("1001/2026");

    await Promise.all(
      everyRun.map(() =>
        replayReading("1001/2026", { kind: "unreadable", reason: "noLotes" }).execute(),
      ),
    );

    // state verification
    expect(await recolhas.findItem("dr", idIncmOf("1001/2026"))).toMatchObject({
      status: "porLer",
      attempts: 1 + RUNS,
      firstSeenAt: morning,
    });
  });

  it("keeps an item collected when one run stores it and the others cannot read it", async () => {
    await leaveUnread("1001/2026");

    await Promise.all(
      everyRun.map((run) =>
        replayReading(
          "1001/2026",
          run === 0
            ? { kind: "empreitada", anuncio: empreitada("1001/2026") }
            : { kind: "unreadable", reason: "noLotes" },
        ).execute(),
      ),
    );

    // state verification
    expect(await concursos.findByAnuncio("dr", idIncmOf("1001/2026"))).toBeDefined();
    expect(await recolhas.findItem("dr", idIncmOf("1001/2026"))).toMatchObject({
      status: "empreitada",
      lastError: null,
    });
    expect((await recolhas.find(day))?.empreitadaAnuncios).toBe(1);
  });

  async function sessionsWaitingOnALock() {
    const result = await database.admin.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
    );

    return result.rows[0]?.n ?? 0;
  }

  it("counts every empreitada of the day, and keeps the outcome of the run that starts meanwhile", async () => {
    const store = new AnuncioStore(dependencies());
    const holder = await database.admin.connect();

    try {
      // Holding the day's row makes every run read it before any of them writes it.
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM recolha WHERE publication_date = $1 FOR NO KEY UPDATE", [
        day,
      ]);

      const starting = batches.open();

      recolhas.start(day, noon, starting);

      const runs = [
        starting.commit(),
        ...everyRun.map(async (run) => {
          const numero = `${2001 + run}/2026`;

          await store.store(itemOf(numero), {
            kind: "empreitada",
            anuncio: empreitada(numero, {
              entidade: { designacao: `Entidade ${run}`, nipcRaw: null },
            }),
          });
          // Nothing is «por ler»: this replay only counts again the dates whose count is stale.
          await replayReading(numero, { kind: "unavailable" }).execute();
        }),
      ];

      await vi.waitFor(async () => expect(await sessionsWaitingOnALock()).toBe(1 + RUNS), {
        timeout: 60_000,
      });
      await holder.query("COMMIT");
      await Promise.all(runs);
    } finally {
      holder.release();
    }

    // state verification
    expect(await recolhas.find(day)).toMatchObject({
      empreitadaAnuncios: RUNS,
      lastOutcome: "failed",
      lastRunAt: noon,
    });
  });

  // Each stored alteração makes the other runs read the concurso again: over 700 tries in all, which
  // take more than a minute on a busy machine.
  it(
    "joins every alteração of one concurso, and shows the data of the latest",
    { timeout: 240_000 },
    async () => {
      const store = new AnuncioStore(dependencies());

      const alters = {
        identificacao: idIncmOf("1001/2026"),
        numero: "1001/2026",
        publicationDate: "2026-09-01",
      };

      await store.store(itemOf("1001/2026"), {
        kind: "empreitada",
        anuncio: empreitada("1001/2026", { publicationDate: "2026-09-01" }),
      });

      // One alteração a day, from 2 September; the first one announces the cancelling.
      const alteracoes = everyRun.map((run) =>
        empreitada(`${3001 + run}/2026`, {
          publicationDate: new Date(Date.UTC(2026, 8, 2 + run)).toISOString().slice(0, 10),
          alters,
          titulo: `Título ${run + 1}`,
          motivo: run === 0 ? "Intenção de cancelamento" : "Prorrogação do prazo",
          deadline: new Date(Date.UTC(2027, 0, 1 + run)),
        }),
      );

      await Promise.all(
        alteracoes.map((anuncio) =>
          store.store(itemOf(anuncio.numero), { kind: "empreitada", anuncio }),
        ),
      );

      const latest = alteracoes.at(-1)!;
      const props = (await concursos.findByAnuncio("dr", alters.identificacao))!.props;

      // state verification
      expect(props.anuncios).toHaveLength(1 + RUNS);
      expect(props.anuncios.filter((each) => each.isCurrent).map((each) => each.numero)).toEqual([
        latest.numero,
      ]);
      expect(props).toMatchObject({
        titulo: latest.titulo,
        deadline: latest.deadline,
        publicationDate: "2026-09-01",
        alterado: true,
        intencaoCancelamento: true,
      });
    },
  );
});
