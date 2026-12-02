import type { Database } from "@prumod/db";
import type { BatchItem } from "drizzle-orm/batch";
import { sqlStateOf } from "../domain/collectionFailed.event";
import { WriteRejected } from "../domain/writeBatch";
import type { WriteBatch, WriteBatches } from "../domain/writeBatch";

/** Queues Drizzle statements and sends them as one Neon HTTP batch: one transaction. */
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

      // The driver's error quotes the statement and its parameters; WriteRejected keeps only
      // the SQLSTATE. Any other error (connection, timeout, permission) is thrown on as it is.
      if (sqlState !== null && /^2[23]/.test(sqlState)) throw new WriteRejected(sqlState);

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
