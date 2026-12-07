import { ok } from "@prumod/shared/model";
import { randomUUID } from "node:crypto";
import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it, vi } from "vitest";
import { empreitada, idIncmOf } from "../../../../../tests/support/anuncios";
import type { AnuncioSource } from "../../infra/outgoing/anuncioSource/anuncio.source";
import type { EntidadeKey } from "../../domain/entidadeAdjudicante";
import {
  CollectAnunciosUseCase,
  CpvTable,
  FixedClock,
  FixtureAnuncioSource,
  InMemoryConcursoRepositorySpy,
  InMemoryCpvTableStateRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  InMemoryWriteBatchesSpy,
} from "../../recolha";
import { WriteConflict } from "../../domain/writeBatch.unitOfWork";

// Typical tests: an anúncio whose concurso is stored but whose feed item has no record goes
// through Concurso.applyAnuncio, twice over two runs, and is never stored again; and two runs that
// race to store the same keys.

/** Another run stores between this run's read and its write: the next read misses what it stored. */
class RacedConcursoRepository extends InMemoryConcursoRepositorySpy {
  private missAnuncio = false;
  private missEntidade = false;

  missNextAnuncioRead() {
    this.missAnuncio = true;
  }

  missNextEntidadeRead() {
    this.missEntidade = true;
  }

  override async findByAnuncio(fonte: "dr", identificacao: string) {
    if (this.missAnuncio) {
      this.missAnuncio = false;

      return undefined;
    }

    return super.findByAnuncio(fonte, identificacao);
  }

  override async findEntidade(key: EntidadeKey) {
    if (this.missEntidade) {
      this.missEntidade = false;

      return undefined;
    }

    return super.findEntidade(key);
  }
}

function collector(
  source: AnuncioSource,
  concursos: InMemoryConcursoRepositorySpy,
  recolhas = new InMemoryRecolhaRepositorySpy(),
) {
  return {
    recolhas,
    useCase: new CollectAnunciosUseCase({
      source,
      concursos,
      recolhas,
      batches: new InMemoryWriteBatchesSpy(),
      cpvState: new InMemoryCpvTableStateRepositorySpy(),
      places: PlaceCatalogue.caop2025(),
      cpvTable: CpvTable.current(),
      clock: new FixedClock(new Date("2026-12-02T10:25:00Z")),
      newId: randomUUID,
    }),
  };
}

describe("CollectAnunciosUseCase", () => {
  it("applies an anúncio its concurso already holds without storing it again", async () => {
    const source = new FixtureAnuncioSource("2026-12-02");
    const concursos = new InMemoryConcursoRepositorySpy();
    const read = { kind: "empreitada", anuncio: empreitada("28442/2026") } as const;

    source.publish(idIncmOf("28442/2026"), read);
    await collector(source, concursos).useCase.execute();

    const [stored] = concursos.all();

    // Two later runs that have lost the item's record: each applies the same IdIncm again.
    for (const run of [1, 2]) {
      const { useCase, recolhas } = collector(source, concursos);

      expect(await useCase.execute(), `run ${run}`).toMatchObject({ isOk: true });
      expect((await recolhas.findItem("dr", idIncmOf("28442/2026")))?.status).toBe("empreitada");
    }

    expect(source.readCount(idIncmOf("28442/2026"))).toBe(3);
    expect(concursos.all()).toEqual([stored]);
  });

  it("takes an anúncio that another run stored first as collected, not «por ler»", async () => {
    const source = new FixtureAnuncioSource("2026-12-02");
    const concursos = new RacedConcursoRepository();

    source.publish(idIncmOf("28442/2026"), {
      kind: "empreitada",
      anuncio: empreitada("28442/2026"),
    });
    await collector(source, concursos).useCase.execute();

    const [stored] = concursos.all();
    const { useCase, recolhas } = collector(source, concursos);

    concursos.missNextAnuncioRead();

    expect(await useCase.execute()).toMatchObject({ isOk: true });
    expect(await recolhas.findItem("dr", idIncmOf("28442/2026"))).toMatchObject({
      status: "empreitada",
      lastError: null,
    });
    expect(concursos.all()).toEqual([stored]);
  });

  it("fails the run on a key conflict that leaves the anúncio unstored, and stores it next run", async () => {
    const source = new FixtureAnuncioSource("2026-12-02");
    const concursos = new RacedConcursoRepository();
    const recolhas = new InMemoryRecolhaRepositorySpy();

    // Another anúncio of the same entidade, stored by a run that raced this one's entidade read.
    source.publish(idIncmOf("28443/2026"), {
      kind: "empreitada",
      anuncio: empreitada("28443/2026"),
    });
    await collector(source, concursos, recolhas).useCase.execute();
    source.publish(idIncmOf("28442/2026"), {
      kind: "empreitada",
      anuncio: empreitada("28442/2026"),
    });
    concursos.missNextEntidadeRead();

    await expect(collector(source, concursos, recolhas).useCase.execute()).rejects.toBeInstanceOf(
      WriteConflict,
    );
    expect(await recolhas.findItem("dr", idIncmOf("28442/2026"))).toBeUndefined();
    expect((await recolhas.find("2026-12-02"))?.lastOutcome).toBe("failed");

    expect(await collector(source, concursos, recolhas).useCase.execute()).toMatchObject({
      isOk: true,
    });
    expect((await recolhas.findItem("dr", idIncmOf("28442/2026")))?.status).toBe("empreitada");
    expect(concursos.all()).toHaveLength(2);
  });

  describe("the date's state before the feed is listed", () => {
    /** A run already went well today; this run's source lists `listing` (pending: never answers). */
    async function afterAnOkRun(listToday: AnuncioSource["listToday"]) {
      const recolhas = new InMemoryRecolhaRepositorySpy();
      const concursos = new InMemoryConcursoRepositorySpy();

      await collector(
        new FixtureAnuncioSource("2026-12-02"),
        concursos,
        recolhas,
      ).useCase.execute();
      expect((await recolhas.find("2026-12-02"))?.lastOutcome).toBe("ok");

      const source: AnuncioSource = {
        listToday,
        read: async () => ({ kind: "outroContrato" }),
      };

      return { recolhas, run: collector(source, concursos, recolhas).useCase.execute() };
    }

    it("reads «falhou» while the run lists the feed, so a run killed there stays failed", async () => {
      const { recolhas } = await afterAnOkRun(() => new Promise(() => {}));

      await vi.waitFor(async () =>
        expect((await recolhas.find("2026-12-02"))?.lastOutcome).toBe("failed"),
      );
    });

    it("puts today's row back when the feed still lists an earlier day", async () => {
      const { recolhas, run } = await afterAnOkRun(async () => ({
        publicationDate: "2026-12-01",
        items: [],
        confirm: async () => {},
      }));

      expect(await run).toEqual(ok({ publicationDate: "2026-12-01" }));
      expect(await recolhas.find("2026-12-02")).toMatchObject({
        lastOutcome: "ok",
        lastRunAt: new Date("2026-12-02T10:25:00Z"),
      });
      expect((await recolhas.find("2026-12-01"))?.lastOutcome).toBe("ok");
    });

    it("creates no row for today when the feed still lists an earlier day", async () => {
      const recolhas = new InMemoryRecolhaRepositorySpy();

      const source: AnuncioSource = {
        listToday: async () => ({
          publicationDate: "2026-12-01",
          items: [],
          confirm: async () => {},
        }),
        read: async () => ({ kind: "outroContrato" }),
      };

      await collector(source, new InMemoryConcursoRepositorySpy(), recolhas).useCase.execute();

      expect(await recolhas.find("2026-12-02")).toBeUndefined();
    });
  });
});
