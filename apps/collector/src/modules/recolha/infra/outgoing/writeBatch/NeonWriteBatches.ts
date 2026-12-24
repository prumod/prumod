import type { Database } from "@prumod/db";
import type { BatchItem } from "drizzle-orm/batch";
import { sqlStateOf } from "../../../domain/collectionFailed";
import { WriteConflict, WriteRejected } from "../../../domain/writeBatch.unitOfWork";
import type { WriteBatch, WriteBatches } from "../../../domain/writeBatch.unitOfWork";

const rejectedData = new Set([
  "22021",
  "22003",
  "22P05",
  "22007",
  "22008",
  "23514",
  "22001",
  "22P02",
]);

const uniqueViolation = "23505";

export class NeonWriteBatch implements WriteBatch {
  private readonly queries: BatchItem<"pg">[] = [];
  private committed = false;

  constructor(private readonly db: Database) {}

  add(query: BatchItem<"pg">) {
    if (this.committed) throw new Error("This batch is already committed.");

    this.queries.push(query);
  }

  async commit() {
    if (this.committed) throw new Error("This batch is already committed.");

    this.committed = true;

    const [first, ...rest] = this.queries;

    if (first === undefined) return;

    try {
      await this.db.batch([first, ...rest]);
    } catch (error) {
      const sqlState = error instanceof Error ? sqlStateOf(error) : null;

      if (sqlState !== null && rejectedData.has(sqlState)) throw new WriteRejected(sqlState);

      if (sqlState === uniqueViolation) throw new WriteConflict(sqlState);

      throw error;
    }
  }
}

export class NeonWriteBatches implements WriteBatches {
  constructor(private readonly db: Database) {}

  open() {
    return new NeonWriteBatch(this.db);
  }
}

export function neonBatch(batch: WriteBatch): NeonWriteBatch {
  if (!(batch instanceof NeonWriteBatch))
    throw new Error("A Drizzle repository needs a Neon write batch.");

  return batch;
}
