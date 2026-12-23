import { createDb } from "@prumod/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../tests/support/disposableDatabase";
import type { RecolhaItemReadModel } from "../../domain/recolha.readModel";
import type { RecolhaRepository } from "./recolha.repository";
import type { WriteBatch, WriteBatches } from "../../domain/writeBatch.unitOfWork";
import { InMemoryRecolhaRepositorySpy } from "./InMemoryRecolhaRepositorySpy";
import { DrizzleRecolhaRepository } from "./DrizzleRecolhaRepository";
import { InMemoryWriteBatchesSpy } from "../../infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";
import { NeonWriteBatches } from "../../infra/outgoing/writeBatch/NeonWriteBatches";

// The shared contract of the RecolhaRepository pair, the Drizzle one as cairn_collector.

type Harness = { repository: RecolhaRepository; batches: WriteBatches; close(): Promise<void> };

const morning = new Date("2026-12-02T08:25:00Z");
const noon = new Date("2026-12-02T12:25:00Z");

function item(
  identificacao: string,
  overrides: Partial<Omit<RecolhaItemReadModel, "attempts">> = {},
): Omit<RecolhaItemReadModel, "attempts"> {
  return {
    fonte: "dr",
    identificacao,
    publicationDate: "2026-12-02",
    link: `https://files.diariodarepublica.pt/cp_hora/2026/12/233/${identificacao}.pdf`,
    status: "outroContrato",
    lastError: null,
    firstSeenAt: morning,
    lastAttemptAt: morning,
    ...overrides,
  };
}

async function inBatch(harness: Harness, write: (batch: WriteBatch) => void) {
  const batch = harness.batches.open();

  write(batch);
  await batch.commit();
}

function contract(name: string, createHarness: () => Promise<Harness>) {
  describe(name + " recolha repository contract", () => {
    let harness: Harness;

    beforeEach(async () => {
      harness = await createHarness();
    });

    afterEach(async () => {
      await harness.close();
    });

    it("lists every «por ler» item of every date, oldest first, and no other item", async () => {
      await inBatch(harness, (batch) => {
        for (const date of ["2026-12-01", "2026-12-02"])
          harness.repository.recordRun(
            { publicationDate: date, lastOutcome: "ok", lastRunAt: morning },
            batch,
          );

        harness.repository.saveItem(
          item("419928460", { status: "porLer", lastError: "alteracao" }),
          batch,
        );
        harness.repository.saveItem(
          item("419999999", { status: "porLer", publicationDate: "2026-12-01" }),
          batch,
        );
        harness.repository.saveItem(
          item("419902002", { status: "porLer", publicationDate: "2026-12-01" }),
          batch,
        );
        harness.repository.saveItem(item("419928443"), batch);
        harness.repository.saveItem(item("419928444", { status: "empreitada" }), batch);
      });

      expect((await harness.repository.listPorLer()).map((each) => each.identificacao)).toEqual([
        "419902002",
        "419999999",
        "419928460",
      ]);
    });

    it("lists the dates whose count of empreitadas differs from their empreitada items, until they are counted", async () => {
      const dates = ["2026-12-01", "2026-12-02", "2026-12-03"];

      await inBatch(harness, (batch) => {
        for (const date of dates) harness.repository.start(date, morning, batch);

        harness.repository.saveItem(
          item("419901001", { status: "empreitada", publicationDate: "2026-12-01" }),
          batch,
        );
        harness.repository.saveItem(
          item("419903001", { status: "empreitada", publicationDate: "2026-12-03" }),
          batch,
        );
        harness.repository.saveItem(item("419902001", { publicationDate: "2026-12-02" }), batch);
        harness.repository.refreshCount("2026-12-01", batch);
      });

      expect(await harness.repository.staleCountDates()).toEqual(["2026-12-03"]);

      await inBatch(harness, (batch) => harness.repository.refreshCount("2026-12-03", batch));

      expect(await harness.repository.staleCountDates()).toEqual([]);
      expect(await harness.repository.find("2026-12-03")).toEqual({
        publicationDate: "2026-12-03",
        lastOutcome: "failed",
        lastRunAt: morning,
        empreitadaAnuncios: 1,
        closedAt: null,
      });
    });

    it("creates no row for a date it counts without one", async () => {
      await inBatch(harness, (batch) => harness.repository.refreshCount("2026-12-02", batch));

      expect(await harness.repository.find("2026-12-02")).toBeUndefined();
    });

    it("puts back what a start replaced, and leaves what another run wrote since", async () => {
      const before = {
        publicationDate: "2026-12-02",
        lastOutcome: "ok",
        lastRunAt: new Date("2026-12-02T07:25:00Z"),
      } as const;

      await inBatch(harness, (batch) => harness.repository.recordRun(before, batch));
      await inBatch(harness, (batch) => harness.repository.start("2026-12-02", morning, batch));
      await inBatch(harness, (batch) => harness.repository.undoStart(before, morning, batch));

      expect(await harness.repository.find("2026-12-02")).toMatchObject(before);

      await inBatch(harness, (batch) => harness.repository.start("2026-12-02", morning, batch));
      await inBatch(harness, (batch) => harness.repository.start("2026-12-02", noon, batch));
      await inBatch(harness, (batch) => harness.repository.undoStart(before, morning, batch));

      expect(await harness.repository.find("2026-12-02")).toMatchObject({
        lastOutcome: "failed",
        lastRunAt: noon,
      });
    });

    it("starts a date as a failed run, and marks an existing run failed until it records its outcome, keeping its count", async () => {
      await inBatch(harness, (batch) => harness.repository.start("2026-12-02", morning, batch));

      expect(await harness.repository.find("2026-12-02")).toEqual({
        publicationDate: "2026-12-02",
        lastOutcome: "failed",
        lastRunAt: morning,
        empreitadaAnuncios: 0,
        closedAt: null,
      });

      await inBatch(harness, (batch) => {
        for (const identificacao of ["419900001", "419900002", "419900003"])
          harness.repository.saveItem(item(identificacao, { status: "empreitada" }), batch);

        harness.repository.recordRun(
          { publicationDate: "2026-12-02", lastOutcome: "ok", lastRunAt: noon },
          batch,
        );
      });
      await inBatch(harness, (batch) => harness.repository.start("2026-12-02", noon, batch));

      // A run that stops before it records its outcome must read «falhou», not the earlier «ok».
      expect(await harness.repository.find("2026-12-02")).toEqual({
        publicationDate: "2026-12-02",
        lastOutcome: "failed",
        lastRunAt: noon,
        empreitadaAnuncios: 3,
        closedAt: null,
      });
    });

    it("counts the attempts at an item and keeps its first sighting", async () => {
      await inBatch(harness, (batch) => {
        harness.repository.start("2026-12-02", morning, batch);
        harness.repository.saveItem(item("419900001"), batch);
        harness.repository.saveItem(
          item("419900002", { status: "porLer", lastError: "alteracao" }),
          batch,
        );
      });
      await inBatch(harness, (batch) =>
        harness.repository.saveItem(
          item("419900002", {
            status: "empreitada",
            lastError: null,
            firstSeenAt: noon,
            lastAttemptAt: noon,
          }),
          batch,
        ),
      );

      expect(await harness.repository.findItem("dr", "419900001")).toEqual({
        ...item("419900001"),
        attempts: 1,
      });
      expect(await harness.repository.findItem("dr", "419900002")).toEqual({
        ...item("419900002", { status: "empreitada", lastAttemptAt: noon }),
        attempts: 2,
      });
      expect(await harness.repository.findItem("dr", "419900003")).toBeUndefined();
    });

    it("keeps an item's empreitada when a later attempt cannot read it, and counts that attempt", async () => {
      await inBatch(harness, (batch) => {
        harness.repository.start("2026-12-02", morning, batch);
        harness.repository.saveItem(item("419900001", { status: "empreitada" }), batch);
      });
      await inBatch(harness, (batch) =>
        harness.repository.saveItem(
          item("419900001", { status: "porLer", lastError: "noLotes", lastAttemptAt: noon }),
          batch,
        ),
      );

      expect(await harness.repository.findItem("dr", "419900001")).toEqual({
        ...item("419900001", { status: "empreitada", lastAttemptAt: noon }),
        attempts: 2,
      });
    });

    it("lists the distinct reasons of a date's «por ler» items, and only that date's", async () => {
      await inBatch(harness, (batch) => {
        harness.repository.start("2026-12-01", morning, batch);
        harness.repository.start("2026-12-02", morning, batch);
        harness.repository.saveItem(
          item("419900001", { status: "porLer", lastError: "alteracao" }),
          batch,
        );
        harness.repository.saveItem(
          item("419900002", { status: "porLer", lastError: "alteracao" }),
          batch,
        );
        harness.repository.saveItem(
          item("419900003", { status: "porLer", lastError: "noContractType" }),
          batch,
        );
        harness.repository.saveItem(item("419900004"), batch);
        harness.repository.saveItem(
          item("419900005", {
            publicationDate: "2026-12-01",
            status: "porLer",
            lastError: "unreadablePdf",
          }),
          batch,
        );
      });

      expect((await harness.repository.porLerReasons("2026-12-02")).sort()).toEqual([
        "alteracao",
        "noContractType",
      ]);
      expect(await harness.repository.porLerReasons("2026-11-30")).toEqual([]);
    });

    it("refuses an item whose date has no recolha, and stores nothing of that batch", async () => {
      await expect(
        inBatch(harness, (batch) => {
          harness.repository.recordRun(
            {
              publicationDate: "2026-12-01",
              lastOutcome: "ok",
              lastRunAt: morning,
            },
            batch,
          );
          harness.repository.saveItem(item("419900001"), batch);
        }),
      ).rejects.toThrow();
      expect(await harness.repository.find("2026-12-01")).toBeUndefined();
    });

    it("closes the open dates before a date, and a later run keeps the closing", async () => {
      await inBatch(harness, (batch) => {
        harness.repository.start("2026-11-30", morning, batch);
        harness.repository.start("2026-12-01", morning, batch);
        harness.repository.start("2026-12-02", morning, batch);
      });
      await inBatch(harness, (batch) => harness.repository.closeBefore("2026-12-02", noon, batch));
      await inBatch(harness, (batch) =>
        harness.repository.recordRun(
          {
            publicationDate: "2026-12-01",
            lastOutcome: "ok",
            lastRunAt: noon,
          },
          batch,
        ),
      );

      expect((await harness.repository.find("2026-11-30"))?.closedAt).toEqual(noon);
      expect((await harness.repository.find("2026-12-01"))?.closedAt).toEqual(noon);
      expect((await harness.repository.find("2026-12-02"))?.closedAt).toBeNull();
    });
  });
}

contract("In-memory", async () => ({
  repository: new InMemoryRecolhaRepositorySpy(),
  batches: new InMemoryWriteBatchesSpy(),
  close: async () => {},
}));

contract("Drizzle", async () => {
  const database = await createDisposableDatabase();
  const db = createDb({ DATABASE_URL: database.urlAs("cairn_collector") });

  return {
    repository: new DrizzleRecolhaRepository(db),
    batches: new NeonWriteBatches(db),
    close: () => database.close(),
  };
});
