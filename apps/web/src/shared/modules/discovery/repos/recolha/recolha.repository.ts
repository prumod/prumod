import type { RecolhaReadModel } from "../../domain/recolha.readModel.js";

/** Reads the collector's recolha table, which the web app may only read. */
export interface RecolhaRepository {
  /** The rows whose publication date is between `from` and `to`, both included. */
  findRange(from: string, to: string): Promise<readonly RecolhaReadModel[]>;
}
