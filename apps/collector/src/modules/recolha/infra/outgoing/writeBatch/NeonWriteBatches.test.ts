import { createDb } from "@prumod/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../../tests/support/disposableDatabase";
import type { DisposableDatabase } from "../../../../../../tests/support/disposableDatabase";
import { WriteConflict, WriteRejected } from "../../../domain/writeBatch.unitOfWork";
import { DrizzleRecolhaRepository } from "../../../repos/recolha/DrizzleRecolhaRepository";
import { NeonWriteBatches } from "./NeonWriteBatches";

// Typical tests: which SQLSTATEs the Neon batch reports as the data's fault, on the disposable
// database as cairn_collector. The concurso repository contract covers the codes a concurso hits.

let database: DisposableDatabase;

beforeAll(async () => {
  database = await createDisposableDatabase();
});

afterAll(async () => {
  await database?.close();
});

function db() {
  return createDb({ DATABASE_URL: database.urlAs("cairn_collector") });
}

async function commitQuery(query: ReturnType<ReturnType<typeof db>["execute"]>) {
  const batch = new NeonWriteBatches(db()).open();

  batch.add(query);
  await batch.commit();
}

describe("NeonWriteBatch", () => {
  it("reports text that does not read as its type as rejected data", async () => {
    const committing = commitQuery(db().execute(sql`select ${"Escola"}::integer`));

    await expect(committing).rejects.toBeInstanceOf(WriteRejected);
    await expect(committing).rejects.toMatchObject({
      sqlState: "22P02",
      message: expect.not.stringContaining("Escola"),
    });
  });

  it.each([
    ["a class 22 code the data alone does not cause", sql`select 1 / 0`, "22012"],
    ["a class 23 code other than a duplicate key", null, "23503"],
  ])("throws %s on as it is, neither rejected data nor a conflict", async (_, query, sqlState) => {
    const batch = new NeonWriteBatches(db()).open();

    if (query === null)
      // An item of a date without its recolha row breaks the foreign key.
      new DrizzleRecolhaRepository(db()).saveItem(
        {
          fonte: "dr",
          identificacao: "419928442",
          publicationDate: "2026-12-02",
          link: "https://files.diariodarepublica.pt/cp_hora/2026/12/233/419928442.pdf",
          status: "empreitada",
          attempts: 1,
          lastError: null,
          firstSeenAt: new Date("2026-12-02T10:25:00Z"),
          lastAttemptAt: new Date("2026-12-02T10:25:00Z"),
        },
        batch,
      );
    else batch.add(db().execute(query));

    const committing = batch.commit();

    await expect(committing).rejects.toMatchObject({ code: sqlState });
    await expect(committing).rejects.not.toBeInstanceOf(WriteRejected);
    await expect(committing).rejects.not.toBeInstanceOf(WriteConflict);
  });
});
