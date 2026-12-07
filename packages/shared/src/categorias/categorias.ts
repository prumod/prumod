import { annexICategorias, annexISubcategorias } from "./internal/annexI";
import { cpvPrefixRows } from "./internal/cpvPrefixRows";
import { POR_CLASSIFICAR } from "./internal/types";
import type { Categoria, CategoriaOfCpv, CpvPrefixEntry, Subcategoria } from "./internal/types";

export { POR_CLASSIFICAR } from "./internal/types";

export type {
  Categoria,
  CategoriaId,
  CategoriaOfCpv,
  CpvPrefixEntry,
  Subcategoria,
  SubcategoriaId,
} from "./internal/types";

/** The 5 categorias of annex I of Lei n.º 41/2015, in the annex's order. */
export const categorias: readonly Categoria[] = annexICategorias;

/** The 59 subcategorias of annex I, in the annex's order: categoria by categoria. */
export const subcategorias: readonly Subcategoria[] = annexISubcategorias;

/**
 * The fixed CPV prefix table that gives a lote its categoria (provisional, approved in
 * https://github.com/prumod/prumod/issues/170). The collector hashes it to know when to recompute.
 */
export const cpvPrefixTable: readonly CpvPrefixEntry[] = cpvPrefixRows;

const subcategoriaById = new Map<string, Subcategoria>(
  subcategorias.map((subcategoria) => [subcategoria.id, subcategoria]),
);

function categoriaByPrefix(table: readonly CpvPrefixEntry[]) {
  return new Map<string, CategoriaOfCpv>(table.map((row) => [row.prefix, row.categoria]));
}

const categoriaByCpvPrefix = categoriaByPrefix(cpvPrefixTable);

/** The subcategoria with this code (for example «2.10»), or undefined when annex I lists none. */
export function findSubcategoria(code: string): Subcategoria | undefined {
  return subcategoriaById.get(code);
}

/**
 * The categoria of the lote's main CPV («Vocabulário Principal»), by the longest prefix in the
 * table; the check digit after a hyphen is ignored. A CPV that no prefix matches is
 * «Por classificar»: the rule never guesses. A `table` other than the fixed one is for the collector,
 * which reads a lote's categoria again when the table changes.
 */
export function categoriaOfCpv(
  cpv: string,
  table: readonly CpvPrefixEntry[] = cpvPrefixTable,
): CategoriaOfCpv {
  const digits = cpv.trim().split("-")[0] ?? "";
  const byPrefix = table === cpvPrefixTable ? categoriaByCpvPrefix : categoriaByPrefix(table);

  for (let length = Math.min(digits.length, 8); length > 0; length -= 1) {
    const categoria = byPrefix.get(digits.slice(0, length));

    if (categoria !== undefined) return categoria;
  }

  return POR_CLASSIFICAR;
}
