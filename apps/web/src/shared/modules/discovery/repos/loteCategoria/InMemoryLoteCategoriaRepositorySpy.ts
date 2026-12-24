import type { CategoriaId } from "@prumod/shared/categorias";
import { Spy } from "@prumod/shared/model";
import type { LoteCategoriaChoice, LoteCategoriaRepository } from "./loteCategoria.repository.js";

export class InMemoryLoteCategoriaRepositorySpy
  extends Spy<LoteCategoriaRepository>
  implements LoteCategoriaRepository
{
  private readonly choices = new Map<string, CategoriaId>();

  private static keyOf(companyId: string, loteId: string) {
    return `${companyId}:${loteId}`;
  }

  categoriaOf(companyId: string, loteId: string): CategoriaId | null {
    return this.choices.get(InMemoryLoteCategoriaRepositorySpy.keyOf(companyId, loteId)) ?? null;
  }

  async find(companyId: string, loteId: string) {
    this.record("find", companyId, loteId);

    return this.categoriaOf(companyId, loteId);
  }

  async set(choice: LoteCategoriaChoice) {
    this.record("set", choice);
    this.choices.set(
      InMemoryLoteCategoriaRepositorySpy.keyOf(choice.companyId, choice.loteId),
      choice.categoria,
    );
  }

  async remove(companyId: string, loteId: string) {
    this.record("remove", companyId, loteId);
    this.choices.delete(InMemoryLoteCategoriaRepositorySpy.keyOf(companyId, loteId));
  }
}
