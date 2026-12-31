import type { Database } from "@prumod/db";
import { recolhaItemTable, recolhaTable } from "@prumod/db/schema/recolha";
import { and, asc, count, eq, isNull, lt, lte, sql } from "drizzle-orm";
import type { RecolhaRepository } from "./recolha.repository";
import { recolhaItemStatuses } from "../../domain/recolha.readModel";
import type {
  RecolhaItemReadModel,
  RecolhaItemStatus,
  RecolhaReadModel,
} from "../../domain/recolha.readModel";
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

  async countItems(publicationDate: string, status: RecolhaItemStatus) {
    const [row] = await this.db
      .select({ value: count() })
      .from(recolhaItemTable)
      .where(
        and(
          eq(recolhaItemTable.publicationDate, publicationDate),
          eq(recolhaItemTable.status, status),
        ),
      );

    return row?.value ?? 0;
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
          setWhere: lte(recolhaTable.lastRunAt, at),
        }),
    );
  }

  saveItem(item: RecolhaItemReadModel, batch: WriteBatch) {
    neonBatch(batch).add(
      this.db
        .insert(recolhaItemTable)
        .values(item)
        .onConflictDoUpdate({
          target: [recolhaItemTable.fonte, recolhaItemTable.identificacao],
          set: {
            link: item.link,
            status: item.status,
            attempts: item.attempts,
            lastError: item.lastError,
            lastAttemptAt: item.lastAttemptAt,
          },
        }),
    );
  }

  recordRun(recolha: Omit<RecolhaReadModel, "closedAt">, markedAt: Date, batch: WriteBatch) {
    neonBatch(batch).add(
      this.db
        .insert(recolhaTable)
        .values(recolha)
        .onConflictDoUpdate({
          target: recolhaTable.publicationDate,
          set: {
            lastOutcome: recolha.lastOutcome,
            lastRunAt: recolha.lastRunAt,
            empreitadaAnuncios: recolha.empreitadaAnuncios,
          },
          setWhere: eq(recolhaTable.lastRunAt, markedAt),
        }),
    );
  }

  recordCount(publicationDate: string, empreitadaAnuncios: number, batch: WriteBatch) {
    neonBatch(batch).add(
      this.db
        .update(recolhaTable)
        .set({ empreitadaAnuncios })
        .where(eq(recolhaTable.publicationDate, publicationDate)),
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
