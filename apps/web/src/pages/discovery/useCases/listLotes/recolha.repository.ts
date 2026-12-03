import type { RecolhaRun } from "@prumod/shared/recolha";

/** The latest run of one publication date, as the collector wrote it. A date with no run has no row. */
export type RecolhaRow = RecolhaRun & { readonly publicationDate: string };

/** Reads the collector's recolha table, which the web app may only read. */
export interface RecolhaRepository {
  /** The rows whose publication date is between `from` and `to`, both included. */
  findRange(from: string, to: string): Promise<readonly RecolhaRow[]>;
}
