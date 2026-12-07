import type { Database } from "@prumod/db";
import { sql } from "drizzle-orm";
import { cpvTableStateTable } from "../../infra/outgoing/drizzle/cpvTableStateTable";
import { neonBatch } from "../../infra/outgoing/writeBatch/NeonWriteBatches";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";
import type { CpvTableStateRepository } from "./cpvTableState.repository";

export class DrizzleCpvTableStateRepository implements CpvTableStateRepository {
  constructor(private readonly db: Database) {}

  async appliedHash() {
    const [row] = await this.db.select().from(cpvTableStateTable).limit(1);

    return row?.tableHash;
  }

  recordApplied(hash: string, at: Date, batch: WriteBatch) {
    neonBatch(batch).add(
      this.db
        .insert(cpvTableStateTable)
        .values({ id: 1, tableHash: hash, appliedAt: at })
        .onConflictDoUpdate({
          target: cpvTableStateTable.id,
          set: { tableHash: sql`excluded.table_hash`, appliedAt: sql`excluded.applied_at` },
        }),
    );
  }
}
