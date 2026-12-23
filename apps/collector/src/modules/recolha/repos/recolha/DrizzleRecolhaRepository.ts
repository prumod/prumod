import type { Database } from "@prumod/db";
import { recolhaItemTable, recolhaTable } from "@prumod/db/schema/recolha";
import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import type { RecolhaRepository } from "./recolha.repository";
import { recolhaItemStatuses } from "../../domain/recolha.readModel";
import type { RecolhaItemReadModel, RecolhaReadModel } from "../../domain/recolha.readModel";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";
import { neonBatch } from "../../infra/outgoing/writeBatch/NeonWriteBatches";

function toRecolha(row: typeof recolhaTable.$inferSelect): RecolhaReadModel {
  if (row.lastOutcome !== "ok" && row.lastOutcome !== "failed")
    throw new Error("Unknown recolha outcome: " + row.lastOutcome);

  return { ...row, lastOutcome: row.lastOutcome };
}

function toItem(row: typeof recolhaItemTable.$inferSelect): RecolhaItemReadModel {
  const status = recolhaItemStatuses.find((each) => each === row.status);

  if (row.fonte !== "dr" || status === undefined)
    throw new Error(`Unknown recolha item ${row.fonte}/${row.status}`);

  return { ...row, fonte: row.fonte, status };
}

// Of two attempts at one item, the one that stored its empreitada wins, whatever their order:
// its concurso is in the same batch. Any other result replaces only «por ler».
const attemptWins = sql`(excluded.status = 'empreitada' or ${recolhaItemTable.status} = 'porLer')`;

export class DrizzleRecolhaRepository implements RecolhaRepository {
  constructor(private readonly db: Database) {}

  async find(publicationDate: string) {
    const [row] = await this.db
      .select()
      .from(recolhaTable)
      .where(eq(recolhaTable.publicationDate, publicationDate))
      .limit(1);

    return row ? toRecolha(row) : undefined;
  }

  async findItem(fonte: "dr", identificacao: string) {
    const [row] = await this.db
      .select()
      .from(recolhaItemTable)
      .where(
        and(eq(recolhaItemTable.fonte, fonte), eq(recolhaItemTable.identificacao, identificacao)),
      )
      .limit(1);

    return row ? toItem(row) : undefined;
  }

  async porLerReasons(publicationDate: string) {
    const rows = await this.db
      .selectDistinct({ lastError: recolhaItemTable.lastError })
      .from(recolhaItemTable)
      .where(
        and(
          eq(recolhaItemTable.publicationDate, publicationDate),
          eq(recolhaItemTable.status, "porLer"),
        ),
      );

    return rows.map((row) => row.lastError);
  }

  async staleCountDates() {
    const rows = await this.db
      .select({ date: recolhaTable.publicationDate })
      .from(recolhaTable)
      .where(
        sql`${recolhaTable.empreitadaAnuncios} <> (
          select count(*) from ${recolhaItemTable}
          where ${recolhaItemTable.publicationDate} = ${recolhaTable.publicationDate}
            and ${recolhaItemTable.status} = 'empreitada')`,
      )
      .orderBy(asc(recolhaTable.publicationDate));

    return rows.map((row) => row.date);
  }

  async listPorLer() {
    const rows = await this.db
      .select()
      .from(recolhaItemTable)
      .where(eq(recolhaItemTable.status, "porLer"))
      .orderBy(
        asc(recolhaItemTable.publicationDate),
        asc(sql`length(${recolhaItemTable.identificacao})`),
        asc(recolhaItemTable.identificacao),
      );

    return rows.map(toItem);
  }

  start(publicationDate: string, at: Date, batch: WriteBatch) {
    neonBatch(batch).add(
      this.db
        .insert(recolhaTable)
        .values({ publicationDate, lastOutcome: "failed", lastRunAt: at, empreitadaAnuncios: 0 })
        .onConflictDoUpdate({
          target: recolhaTable.publicationDate,
          set: { lastOutcome: "failed", lastRunAt: at },
        }),
    );
  }

  saveItem(item: Omit<RecolhaItemReadModel, "attempts">, batch: WriteBatch) {
    neonBatch(batch).add(
      this.db
        .insert(recolhaItemTable)
        .values({ ...item, attempts: 1 })
        .onConflictDoUpdate({
          target: [recolhaItemTable.fonte, recolhaItemTable.identificacao],
          set: {
            link: item.link,
            status: sql`case when ${attemptWins} then excluded.status else ${recolhaItemTable.status} end`,
            attempts: sql`${recolhaItemTable.attempts} + 1`,
            lastError: sql`case when ${attemptWins} then excluded.last_error else ${recolhaItemTable.lastError} end`,
            lastAttemptAt: item.lastAttemptAt,
          },
        }),
    );
  }

  recordRun(recolha: Omit<RecolhaReadModel, "closedAt" | "empreitadaAnuncios">, batch: WriteBatch) {
    neonBatch(batch).add(
      this.db
        .insert(recolhaTable)
        .values({ ...recolha, empreitadaAnuncios: 0 })
        .onConflictDoUpdate({
          target: recolhaTable.publicationDate,
          set: { lastOutcome: recolha.lastOutcome, lastRunAt: recolha.lastRunAt },
        }),
    );
    this.refreshCount(recolha.publicationDate, batch);
  }

  undoStart(
    before: Pick<RecolhaReadModel, "publicationDate" | "lastOutcome" | "lastRunAt">,
    startedAt: Date,
    batch: WriteBatch,
  ) {
    neonBatch(batch).add(
      this.db
        .update(recolhaTable)
        .set({ lastOutcome: before.lastOutcome, lastRunAt: before.lastRunAt })
        .where(
          and(
            eq(recolhaTable.publicationDate, before.publicationDate),
            eq(recolhaTable.lastOutcome, "failed"),
            eq(recolhaTable.lastRunAt, startedAt),
          ),
        ),
    );
  }

  refreshCount(publicationDate: string, batch: WriteBatch) {
    const ofDate = eq(recolhaTable.publicationDate, publicationDate);

    // The row is locked by a statement of its own. A statement counts the items committed before it
    // starts: one that started and then waited for the lock would write the count from before the wait.
    neonBatch(batch).add(
      this.db
        .select({ publicationDate: recolhaTable.publicationDate })
        .from(recolhaTable)
        .where(ofDate)
        .for("no key update"),
    );
    neonBatch(batch).add(
      this.db
        .update(recolhaTable)
        .set({
          empreitadaAnuncios: sql`(
            select count(*) from ${recolhaItemTable}
            where ${recolhaItemTable.publicationDate} = ${publicationDate}
              and ${recolhaItemTable.status} = 'empreitada')`,
        })
        .where(ofDate),
    );
  }

  closeBefore(publicationDate: string, at: Date, batch: WriteBatch) {
    neonBatch(batch).add(
      this.db
        .update(recolhaTable)
        .set({ closedAt: at })
        .where(
          and(lt(recolhaTable.publicationDate, publicationDate), isNull(recolhaTable.closedAt)),
        ),
    );
  }
}
