import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../tests/support/disposableDatabase";
import { empreitada, idIncmOf, lote } from "../../../../../tests/support/anuncios";
import { parsedReal, realAnuncios } from "../../../../../tests/support/realAnuncios";
import { Concurso } from "../../domain/Concurso.entity";
import { CpvTable } from "../../domain/cpvTable";
import type { ConcursoRepository } from "./concurso.repository";
import { entidadeKey } from "../../domain/entidadeAdjudicante";
import type { ParsedAnuncio, ParsedLote } from "../../domain/anuncio";
import { WriteConflict, WriteRejected, WriteStale } from "../../domain/writeBatch.unitOfWork";
import type { WriteBatches } from "../../domain/writeBatch.unitOfWork";
import { InMemoryConcursoRepositorySpy } from "./InMemoryConcursoRepositorySpy";
import { DrizzleConcursoRepository } from "./DrizzleConcursoRepository";
import { InMemoryWriteBatchesSpy } from "../../infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";
import { NeonWriteBatches } from "../../infra/outgoing/writeBatch/NeonWriteBatches";

// The shared contract of the ConcursoRepository and WriteBatch pairs: the in-memory adapters must
// behave as the Drizzle ones do on the disposable database, connected as cairn_collector.

type Harness = {
  repository: ConcursoRepository;
  batches: WriteBatches;
  /** When the adapter keeps them: the `updated_at` of each lote of a concurso, by lote number. */
  loteUpdatedAt?(concursoId: string): Promise<Map<number, string>>;
  close(): Promise<void>;
};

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
    cpvTable: CpvTable.current(),
    collectedAt: new Date("2026-12-02T10:30:00Z"),
    newId: randomUUID,
  }).getOrThrow();
}

/** A concurso as the domain builds it, with what the database refuses to store. */
function refusedConcurso(change: { texto?: string; lotes?: readonly ParsedLote[] }) {
  const anuncio = empreitada("28442/2026", change);
  const key = entidadeKey(anuncio.entidade.designacao, anuncio.entidade.nipcRaw);

  return Concurso.fromFirstAnuncio(anuncio, {
    entidade: { ...key, id: randomUUID() },
    places,
    cpvTable: CpvTable.current(),
    collectedAt: new Date("2026-12-02T10:30:00Z"),
    newId: randomUUID,
  }).getOrThrow();
}

/** Saves a new concurso and returns it as stored: only a concurso that was read can be changed. */
async function save(harness: Harness, concurso: Concurso) {
  const batch = harness.batches.open();

  harness.repository.saveNew(concurso, batch);
  await batch.commit();

  const [anuncio] = concurso.props.anuncios;

  return (await harness.repository.findByAnuncio("dr", anuncio!.identificacao))!;
}

async function saveChanges(harness: Harness, concurso: Concurso) {
  const batch = harness.batches.open();

  harness.repository.save(concurso, batch);
  await batch.commit();
}

const context = {
  places,
  cpvTable: CpvTable.current(),
  collectedAt: new Date("2026-12-03T09:00:00Z"),
  newId: randomUUID,
};

function openedFrom(anuncio: ParsedAnuncio) {
  const key = entidadeKey(anuncio.entidade.designacao, anuncio.entidade.nipcRaw);

  return Concurso.fromFirstAnuncio(anuncio, {
    ...context,
    entidade: { ...key, id: randomUUID() },
  }).getOrThrow();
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

    it("saves a concurso opened by an alteração, with its altered anúncio as an entry without a link", async () => {
      const concurso = openedFrom(parsedReal(realAnuncios.moldeDeMeãsAlterado));

      await save(harness, concurso);

      const found = await harness.repository.findByAnuncio(
        "dr",
        realAnuncios.moldeDeMeãs.identificacao,
      );

      expect(found?.props).toEqual(concurso.props);
      expect(found?.props.anuncios[0]).toMatchObject({ link: null, collectedAt: null });
    });

    it("saves the alteração that joins a stored concurso: the new anúncio, the new head and the new data", async () => {
      const original = openedFrom(parsedReal(realAnuncios.moldeDeMeãs));

      const stored = await save(harness, original);

      const altered = stored
        .applyAnuncio(parsedReal(realAnuncios.moldeDeMeãsAlterado), context)
        .getOrThrow();

      await saveChanges(harness, altered);

      const found = await harness.repository.findByAnuncio(
        "dr",
        realAnuncios.moldeDeMeãsAlterado.identificacao,
      );

      expect(found?.id).toBe(original.id);
      expect(found?.props).toEqual(altered.props);
    });

    it("writes only what changed: a lote that the alteração leaves alone keeps its updated_at", async () => {
      if (harness.loteUpdatedAt === undefined) return;

      const original = openedFrom(
        empreitada("1001/2026", {
          lotes: [lote({ numero: 1 }), lote({ numero: 2, obra: "Segundo" })],
        }),
      );

      await save(harness, original);

      const before = await harness.loteUpdatedAt(original.id);

      const stored = (await harness.repository.findByAnuncio("dr", "419901001"))!;

      await saveChanges(
        harness,
        stored
          .applyAnuncio(
            empreitada("2002/2026", {
              alters: {
                identificacao: "419901001",
                numero: "1001/2026",
                publicationDate: "2026-11-25",
              },
              lotes: [lote({ numero: 1, obra: "Revisto" })],
            }),
            context,
          )
          .getOrThrow(),
      );

      const after = await harness.loteUpdatedAt(original.id);

      expect(after.get(1)).not.toBe(before.get(1));
      expect(after.get(2)).toBe(before.get(2));
    });

    it("refuses a change worked out from a state that another run has replaced, and stores nothing of the batch", async () => {
      const read = await save(harness, openedFrom(empreitada("1001/2026")));

      const altering = (numero: string) =>
        read
          .applyAnuncio(
            empreitada(numero, {
              titulo: "Título de " + numero,
              lotes: [lote({ numero: 1 }), lote({ numero: 2 })],
              alters: {
                identificacao: "419901001",
                numero: "1001/2026",
                publicationDate: "2026-12-02",
              },
            }),
            context,
          )
          .getOrThrow();

      const first = altering("2002/2026");

      await saveChanges(harness, first);
      await expect(saveChanges(harness, altering("2003/2026"))).rejects.toBeInstanceOf(WriteStale);

      const found = await harness.repository.findByAnuncio("dr", "419901001");

      expect(found?.props).toEqual(first.props);
    });

    it("saves a lote the alteração adds, and keeps the id of the lotes it had", async () => {
      const original = openedFrom(empreitada("1001/2026", { lotes: [lote({ numero: 1 })] }));

      const stored = await save(harness, original);

      const altered = stored
        .applyAnuncio(
          empreitada("2002/2026", {
            alters: {
              identificacao: "419901001",
              numero: "1001/2026",
              publicationDate: "2026-11-25",
            },
            lotes: [lote({ numero: 1, obra: "Revista" }), lote({ numero: 2 })],
          }),
          context,
        )
        .getOrThrow();

      await saveChanges(harness, altered);

      const found = await harness.repository.findByAnuncio("dr", "419902002");

      expect(found?.props.lotes.map((each) => each.numero)).toEqual([1, 2]);
      expect(found?.props.lotes[0]?.id).toBe(original.props.lotes[0]!.id);
      expect(found?.props.lotes[0]?.obra).toBe("Revista");
      expect(found?.props.lotesAlterados).toBe(true);
    });

    it("saves the link that a late original gives its header-only entry", async () => {
      const opened = openedFrom(parsedReal(realAnuncios.moldeDeMeãsAlterado));

      const stored = await save(harness, opened);

      const completed = stored
        .applyAnuncio(parsedReal(realAnuncios.moldeDeMeãs), context)
        .getOrThrow();

      await saveChanges(harness, completed);

      const found = await harness.repository.findByAnuncio(
        "dr",
        realAnuncios.moldeDeMeãs.identificacao,
      );

      expect(found?.props).toEqual(completed.props);
      expect(found?.props.anuncios[0]?.link).not.toBeNull();
    });

    it("stores nothing of a batch whose alteração repeats an anúncio of another concurso", async () => {
      await save(harness, concursoOf("28442/2026"));
      await save(harness, concursoOf("28443/2026", null, "Junta de Freguesia de Ul"));

      const other = (await harness.repository.findByAnuncio("dr", "419928443"))!;

      const clash = other
        .applyAnuncio(
          empreitada("28442/2026", {
            alters: {
              identificacao: "419928443",
              numero: "28443/2026",
              publicationDate: "2026-12-02",
            },
          }),
          context,
        )
        .getOrThrow();

      await expect(saveChanges(harness, clash)).rejects.toMatchObject({
        constructor: WriteConflict,
        sqlState: "23505",
      });
      expect(
        (await harness.repository.findByAnuncio("dr", "419928443"))?.props.anuncios,
      ).toHaveLength(1);
    });

    it("reads the categoria of the CPV again for every lote, and changes nothing else", async () => {
      const concurso = concursoOf("28442/2026");

      await save(harness, concurso);

      // CPV 45214210 is «1.ª Edifícios»; the other lote's 45000000 is «Por classificar».
      const table = new CpvTable([
        { prefix: "45214210", categoria: "5", label: "Escolas" },
        { prefix: "45000000", categoria: "2", label: "Construção" },
      ]);

      const batch = harness.batches.open();

      await harness.repository.recomputeCategoriasCpv(table, batch);
      await batch.commit();

      const found = await harness.repository.findByAnuncio("dr", "419928442");

      expect(found?.props.lotes.map((each) => each.categoriaCpv)).toEqual(["5", "2"]);
      expect(found?.props).toEqual(concurso.withCategoriasOfCpv(table).props);
    });

    it("reads the anúncios oldest first, with the IdIncm compared as a number", async () => {
      // 99999/2026 has a 9-digit IdIncm and 100000/2026 a 10-digit one: as text, the longer sorts first.
      const original = openedFrom(empreitada("99999/2026", { publicationDate: "2026-12-01" }));
      const stored = await save(harness, original);

      const altered = stored
        .applyAnuncio(
          empreitada("100000/2026", {
            publicationDate: "2026-12-01",
            alters: {
              identificacao: idIncmOf("99999/2026"),
              numero: "99999/2026",
              publicationDate: "2026-12-01",
            },
          }),
          context,
        )
        .getOrThrow();

      await saveChanges(harness, altered);

      const found = await harness.repository.findByAnuncio("dr", idIncmOf("99999/2026"));

      expect(found?.props.anuncios.map((each) => each.numero)).toEqual([
        "99999/2026",
        "100000/2026",
      ]);
      expect(found?.props).toEqual(altered.props);
    });

    it("clears a stored categoria of the CPV when the table no longer places the CPV", async () => {
      const concurso = concursoOf("28442/2026");

      await save(harness, concurso);
      expect(concurso.props.lotes[0]?.categoriaCpv).not.toBeNull();

      const batch = harness.batches.open();

      await harness.repository.recomputeCategoriasCpv(new CpvTable([]), batch);
      await batch.commit();

      const found = await harness.repository.findByAnuncio("dr", "419928442");

      expect(found?.props.lotes.map((each) => each.categoriaCpv)).toEqual([null, null]);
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
    async loteUpdatedAt(concursoId: string) {
      const { rows } = await database.admin.query<{ numero: number; updated_at: Date }>(
        "SELECT numero, updated_at FROM lote WHERE concurso_id = $1",
        [concursoId],
      );

      return new Map(rows.map((row) => [row.numero, row.updated_at.toISOString()]));
    },
    close: () => database.close(),
  };
});
