import { POR_CLASSIFICAR, type CategoriaOfCpv } from "@prumod/shared/categorias";
import type { CandidateLoteReadModel, PublicLoteReadModel } from "./candidateLote.readModel.js";

/** Where a lote's categoria comes from: the company's own choice, or the lote's CPV. */
export type CategoriaOrigin = "manual" | "cpv";

/** The categoria a company sees on a lote, with its origin. */
export type LoteCategoria = {
  readonly categoria: CategoriaOfCpv;
  readonly origem: CategoriaOrigin;
};

/** The categoria that the lote's CPV gives by the current table, or «Por classificar». */
export function cpvCategoriaOf(lote: Pick<PublicLoteReadModel, "categoriaCpv">): LoteCategoria {
  return { categoria: lote.categoriaCpv ?? POR_CLASSIFICAR, origem: "cpv" };
}

/** The company's manual categoria when it chose one, else the CPV one. */
export function categoriaOfLote(
  lote: Pick<CandidateLoteReadModel, "categoriaCpv" | "categoriaManual">,
): LoteCategoria {
  if (lote.categoriaManual !== null) return { categoria: lote.categoriaManual, origem: "manual" };

  return cpvCategoriaOf(lote);
}
