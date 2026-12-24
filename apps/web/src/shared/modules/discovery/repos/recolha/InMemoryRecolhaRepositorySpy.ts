import { Spy } from "@prumod/shared/model";
import type { RecolhaReadModel } from "../../domain/recolha.readModel.js";
import type { RecolhaRepository } from "./recolha.repository.js";

export class InMemoryRecolhaRepositorySpy
  extends Spy<RecolhaRepository>
  implements RecolhaRepository
{
  constructor(private readonly rows: readonly RecolhaReadModel[]) {
    super();
  }

  async findRange(from: string, to: string) {
    this.record("findRange", from, to);

    return this.rows.filter((row) => row.publicationDate >= from && row.publicationDate <= to);
  }
}
