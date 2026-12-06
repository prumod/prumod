import type { CategoriaOfCpv } from "@prumod/shared/categorias";
import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import { categoriaOfLote } from "./loteCategoria.js";
import type { LoteFilter } from "./lote.filter.js";

/**
 * The categoria the company sees on the lote (its manual one, else the CPV one, else «Por classificar») among the chosen ones; none chosen
 * applies no filter.
 */
export class CategoriaFilter implements LoteFilter {
  private readonly chosen: ReadonlySet<CategoriaOfCpv>;

  constructor(categorias: readonly CategoriaOfCpv[]) {
    this.chosen = new Set(categorias);
  }

  admits(lote: CandidateLoteReadModel): boolean {
    if (this.chosen.size === 0) return true;

    return this.chosen.has(categoriaOfLote(lote).categoria);
  }
}
