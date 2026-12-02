import type { Database } from "@prumod/db";
import type { BatchItem } from "drizzle-orm/batch";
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

    if (first !== undefined) await this.db.batch([first, ...rest]);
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
