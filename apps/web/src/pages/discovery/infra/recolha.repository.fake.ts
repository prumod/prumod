import type { RecolhaRepository, RecolhaRow } from "../useCases/listLotes/recolha.repository.js";

/** The recolha rows held in memory: the same answers as the Drizzle adapter's table. */
export class InMemoryRecolhaRepository implements RecolhaRepository {
  constructor(private readonly rows: readonly RecolhaRow[]) {}

  async findRange(from: string, to: string) {
    return this.rows.filter((row) => row.publicationDate >= from && row.publicationDate <= to);
  }
}
