import { and, eq } from "drizzle-orm";
import type { Database } from "@prumod/db";
import type { CategoriaId } from "@prumod/shared/categorias";
import { loteCategoriaManualTable } from "../../infra/outgoing/drizzle/loteCategoriaManualTable.server.js";
import type { LoteCategoriaChoice, LoteCategoriaRepository } from "./loteCategoria.repository.js";

/** Reads and writes the companies' manual categorias in `lote_categoria_manual`. */
export class DrizzleLoteCategoriaRepository implements LoteCategoriaRepository {
  constructor(private readonly db: Database) {}

  async find(companyId: string, loteId: string) {
    const [row] = await this.db
      .select({ categoria: loteCategoriaManualTable.categoria })
      .from(loteCategoriaManualTable)
      .where(
        and(
          eq(loteCategoriaManualTable.companyId, companyId),
          eq(loteCategoriaManualTable.loteId, loteId),
        ),
      );

    // SAFETY: the lote_categoria_manual_categoria_check constraint allows only the five categoria ids.
    return row === undefined ? null : (row.categoria as CategoriaId);
  }

  async set({ companyId, loteId, categoria, setBy }: LoteCategoriaChoice) {
    const record = {
      categoria,
      setByUserId: setBy.userId,
      setByActor: setBy.kind,
      setAt: new Date(),
    };

    await this.db
      .insert(loteCategoriaManualTable)
      .values({ companyId, loteId, ...record })
      .onConflictDoUpdate({
        target: [loteCategoriaManualTable.companyId, loteCategoriaManualTable.loteId],
        set: record,
      });
  }

  async remove(companyId: string, loteId: string) {
    await this.db
      .delete(loteCategoriaManualTable)
      .where(
        and(
          eq(loteCategoriaManualTable.companyId, companyId),
          eq(loteCategoriaManualTable.loteId, loteId),
        ),
      );
  }
}
