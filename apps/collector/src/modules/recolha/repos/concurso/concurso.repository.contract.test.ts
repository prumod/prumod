import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../tests/support/disposableDatabase";
import { empreitada, lote } from "../../../../../tests/support/anuncios";
import { Concurso } from "../../domain/Concurso.entity";
import type { ConcursoRepository } from "./concurso.repository";
import { entidadeKey } from "../../domain/entidadeAdjudicante";
import type { ParsedLote } from "../../domain/anuncio";
import { WriteConflict, WriteRejected } from "../../domain/writeBatch.unitOfWork";
import type { WriteBatches } from "../../domain/writeBatch.unitOfWork";
import { InMemoryConcursoRepositorySpy } from "./InMemoryConcursoRepositorySpy";
import { DrizzleConcursoRepository } from "./DrizzleConcursoRepository";
import { InMemoryWriteBatchesSpy } from "../../infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";
import { NeonWriteBatches } from "../../infra/outgoing/writeBatch/NeonWriteBatches";

// The shared contract of the ConcursoRepository and WriteBatch pairs: the in-memory adapters must
// behave as the Drizzle ones do on the disposable database, connected as cairn_collector.

type Harness = { repository: ConcursoRepository; batches: WriteBatches; close(): Promise<void> };

const places = PlaceCatalogue.caop2025();

function concursoOf(numero: string, nipcRaw: string | null = "506302970", designacao?: string) {
  const anuncio = empreitada(numero, {
    entidade: { designacao: designacao ?? "Município de Oliveira de Azeméis", nipcRaw },
    lotes: [
      lote({ numero: 1 }),
      lote({
        numero: 2,
        cpv: "45000000",
        valorCents: null,
        prazoExecucaoDias: null,
        locais: [{ distrito: "Coimbra", concelho: "Todos", freguesia: "Todas" }],
      }),
    ],
  });

  const key = entidadeKey(anuncio.entidade.designacao, anuncio.entidade.nipcRaw);

  return Concurso.fromFirstAnuncio(anuncio, {
    entidade: { ...key, id: randomUUID() },
    places,
    collectedAt: new Date("2026-12-02T10:30:00Z"),
    newId: randomUUID,
  });
}

/** A concurso as the domain builds it, with what the database refuses to store. */
function refusedConcurso(change: { texto?: string; lotes?: readonly ParsedLote[] }) {
  const anuncio = empreitada("28442/2026", change);
  const key = entidadeKey(anuncio.entidade.designacao, anuncio.entidade.nipcRaw);

  return Concurso.fromFirstAnuncio(anuncio, {
    entidade: { ...key, id: randomUUID() },
    places,
    collectedAt: new Date("2026-12-02T10:30:00Z"),
    newId: randomUUID,
  });
}

async function save(harness: Harness, concurso: Concurso) {
  const batch = harness.batches.open();

  harness.repository.saveNew(concurso, batch);
  await batch.commit();
}

function contract(name: string, createHarness: () => Promise<Harness>) {
  describe(name + " concurso repository contract", () => {
    let harness: Harness;

    beforeEach(async () => {
      harness = await createHarness();
    });

    afterEach(async () => {
      await harness.close();
    });

    it("finds nothing for an anúncio it never saved", async () => {
      expect(await harness.repository.findByAnuncio("dr", "419900001")).toBeUndefined();
    });

    it("saves a new concurso and finds it, whole, by its anúncio", async () => {
      const concurso = concursoOf("28442/2026");

      await save(harness, concurso);

      const found = await harness.repository.findByAnuncio("dr", "419928442");

      expect(found?.id).toBe(concurso.id);
      expect(found?.props).toEqual(concurso.props);
    });

    it("finds an entidade by its NIPC, and one without a NIPC by its designação", async () => {
      const withNipc = concursoOf("28442/2026");
      const withoutNipc = concursoOf("28443/2026", null, "Junta  de Freguesia\nde Ul");

      await save(harness, withNipc);
      await save(harness, withoutNipc);

      expect(
        await harness.repository.findEntidade(entidadeKey("Outro nome", "PT 506 302 970")),
      ).toEqual(withNipc.props.entidade);
      expect(
        await harness.repository.findEntidade(entidadeKey("Junta de Freguesia de Ul", null)),
      ).toEqual(withoutNipc.props.entidade);
      expect(
        await harness.repository.findEntidade(
          entidadeKey("Município de Oliveira de Azeméis", null),
        ),
      ).toBeUndefined();
    });

    it.each([
      ["a NUL character", { texto: "Anúncio\u0000" }, "22021"],
      ["lote number 0", { lotes: [lote({ numero: 0 })] }, "23514"],
      ["a lote number beyond smallint", { lotes: [lote({ numero: 40_000 })] }, "22003"],
    ] satisfies [string, { texto?: string; lotes?: readonly ParsedLote[] }, string][])(
      "refuses %s as a rejected write with its SQLSTATE, and stores nothing of the batch",
      async (_, change, sqlState) => {
        const refused = refusedConcurso(change);
        const saving = save(harness, refused);

        await expect(saving).rejects.toBeInstanceOf(WriteRejected);
        await expect(saving).rejects.toMatchObject({
          sqlState,
          message: expect.not.stringMatching(/Anúncio|Escola/),
        });
        expect(await harness.repository.findByAnuncio("dr", "419928442")).toBeUndefined();
      },
    );

    // The parser reads a repeated lote number as unreadable, so only a defect reaches this: a key
    // conflict, never data to set aside.
    it("refuses a repeated lote number as a key conflict, and stores nothing of the batch", async () => {
      const refused = refusedConcurso({ lotes: [lote({ numero: 1 }), lote({ numero: 1 })] });
      const saving = save(harness, refused);

      await expect(saving).rejects.toBeInstanceOf(WriteConflict);
      await expect(saving).rejects.toMatchObject({
        sqlState: "23505",
        message: expect.not.stringMatching(/Anúncio|Escola/),
      });
      expect(await harness.repository.findByAnuncio("dr", "419928442")).toBeUndefined();
    });

    it("stores nothing of a batch that holds an anúncio it already has", async () => {
      await save(harness, concursoOf("28442/2026"));

      const again = concursoOf("28442/2026", null, "Outra entidade");

      await expect(save(harness, again)).rejects.toMatchObject({
        constructor: WriteConflict,
        sqlState: "23505",
      });
      expect((await harness.repository.findByAnuncio("dr", "419928442"))?.id).not.toBe(again.id);
      expect(
        await harness.repository.findEntidade(entidadeKey("Outra entidade", null)),
      ).toBeUndefined();
    });
  });
}

contract("In-memory", async () => ({
  repository: new InMemoryConcursoRepositorySpy(),
  batches: new InMemoryWriteBatchesSpy(),
  close: async () => {},
}));

contract("Drizzle", async () => {
  const database = await createDisposableDatabase();
  const db = createDb({ DATABASE_URL: database.urlAs("cairn_collector") });

  return {
    repository: new DrizzleConcursoRepository(db),
    batches: new NeonWriteBatches(db),
    close: () => database.close(),
  };
});
