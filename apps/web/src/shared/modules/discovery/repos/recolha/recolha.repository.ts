import type { RecolhaReadModel } from "../../domain/recolha.readModel.js";

export interface RecolhaRepository {
  findRange(from: string, to: string): Promise<readonly RecolhaReadModel[]>;
}
