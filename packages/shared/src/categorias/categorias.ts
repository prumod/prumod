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

export const categorias: readonly Categoria[] = annexICategorias;

export const subcategorias: readonly Subcategoria[] = annexISubcategorias;

export const cpvPrefixTable: readonly CpvPrefixEntry[] = cpvPrefixRows;

const subcategoriaById = new Map<string, Subcategoria>(
  subcategorias.map((subcategoria) => [subcategoria.id, subcategoria]),
);

function categoriaByPrefix(table: readonly CpvPrefixEntry[]) {
  return new Map<string, CategoriaOfCpv>(table.map((row) => [row.prefix, row.categoria]));
}

const categoriaByCpvPrefix = categoriaByPrefix(cpvPrefixTable);

export function findSubcategoria(code: string): Subcategoria | undefined {
  return subcategoriaById.get(code);
}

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
