import { POR_CLASSIFICAR, type CategoriaOfCpv } from "@prumod/shared/categorias";
import type { CandidateLoteReadModel, PublicLoteReadModel } from "./candidateLote.readModel.js";

export type CategoriaOrigin = "manual" | "cpv";

export type LoteCategoria = {
  readonly categoria: CategoriaOfCpv;
  readonly origem: CategoriaOrigin;
};

export function cpvCategoriaOf(lote: Pick<PublicLoteReadModel, "categoriaCpv">): LoteCategoria {
  return { categoria: lote.categoriaCpv ?? POR_CLASSIFICAR, origem: "cpv" };
}

export function categoriaOfLote(
  lote: Pick<CandidateLoteReadModel, "categoriaCpv" | "categoriaManual">,
): LoteCategoria {
  if (lote.categoriaManual !== null) return { categoria: lote.categoriaManual, origem: "manual" };

  return cpvCategoriaOf(lote);
}
