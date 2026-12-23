import type { Database } from "@prumod/db";
import type { BatchItem } from "drizzle-orm/batch";
import { z } from "zod";
import { sqlStateOf } from "../../../domain/collectionFailed";
import { WriteConflict, WriteRejected, WriteStale } from "../../../domain/writeBatch.unitOfWork";
import type { WriteBatch, WriteBatches } from "../../../domain/writeBatch.unitOfWork";

/**
 * The SQLSTATEs that only the stored values cause, whatever the schema and the other rows: an
 * anúncio that carries such a value stays «por ler». Any other code, such as a missing column, a
 * missing grant or a broken foreign key, is a defect or an outage and fails the run.
 */
const rejectedData = new Set([
  // A character the encoding cannot hold, such as a NUL in text.
  "22021",
  // A number beyond its column's type, such as a lote number above smallint.
  "22003",
  // A character in text that the database's encoding cannot convert (untranslatable_character).
  "22P05",
  // A date or time that does not exist, or that its column cannot hold.
  "22007",
  "22008",
  // A value a CHECK constraint refuses, such as lote number 0.
  "23514",
  // Text longer than its column allows.
  "22001",
  // A text value that does not read as its column's type.
  "22P02",
]);

/** The duplicate key SQLSTATE: a row with the same unique key already exists. */
const uniqueViolation = "23505";

/** The NULL that `DrizzleConcursoRepository.save` sets when the row is not the one it read. */
const staleConcurso = z.object({
  code: z.literal("23502"),
  table: z.literal("concurso"),
  column: z.literal("updated_at"),
});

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

      // The driver's error quotes the statement and its parameters; WriteRejected and
      // WriteConflict keep only the SQLSTATE. Any other error (connection, timeout, permission,
      // another constraint) is thrown on as it is.
      if (sqlState !== null && rejectedData.has(sqlState)) throw new WriteRejected(sqlState);

      if (
        error instanceof Error &&
        [error, error.cause].some((each) => staleConcurso.safeParse(each).success)
      )
        throw new WriteStale();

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
