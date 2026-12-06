import type { Database } from "@prumod/db";
import { recolhaTable } from "@prumod/db/schema/recolha";
import { and, gte, lte, sql } from "drizzle-orm";
import type { RecolhaReadModel } from "../../domain/recolha.readModel.js";
import type { RecolhaRepository } from "./recolha.repository.js";

export class DrizzleRecolhaRepository implements RecolhaRepository {
  constructor(private readonly db: Database) {}

  // The date is read as text: the driver returns a date column as a Date in some runtimes, and the
  // listing matches rows to dates by their YYYY-MM-DD text (as the lote repository does).
  async findRange(from: string, to: string): Promise<RecolhaReadModel[]> {
    const rows = await this.db
      .select({
        publicationDate: sql<string>`to_char(${recolhaTable.publicationDate}, 'YYYY-MM-DD')`,
        lastOutcome: recolhaTable.lastOutcome,
        empreitadaAnuncios: recolhaTable.empreitadaAnuncios,
      })
      .from(recolhaTable)
      .where(and(gte(recolhaTable.publicationDate, from), lte(recolhaTable.publicationDate, to)));

    return rows.map((row) => {
      if (row.lastOutcome !== "ok" && row.lastOutcome !== "failed")
        throw new Error("Unknown recolha outcome: " + row.lastOutcome);

      return {
        publicationDate: row.publicationDate,
        lastOutcome: row.lastOutcome,
        empreitadaAnuncios: row.empreitadaAnuncios,
      };
    });
  }
}
