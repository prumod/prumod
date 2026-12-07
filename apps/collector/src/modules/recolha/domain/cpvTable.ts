import { categoriaOfCpv, cpvPrefixTable, POR_CLASSIFICAR } from "@prumod/shared/categorias";
import type { CategoriaId, CpvPrefixEntry } from "@prumod/shared/categorias";

/**
 * The CPV prefix table that gives a lote its categoria, with the content hash the collector stores
 * to know when the lotes' categorias must be read again (design #205).
 */
export class CpvTable {
  constructor(private readonly rows: readonly CpvPrefixEntry[]) {}

  /** The table the shared package fixes today. */
  static current() {
    return new CpvTable(cpvPrefixTable);
  }

  /** The annex I categoria of a CPV; null is «Por classificar». */
  categoriaOf(cpv: string | null): CategoriaId | null {
    if (cpv === null) return null;

    const categoria = categoriaOfCpv(cpv, this.rows);

    return categoria === POR_CLASSIFICAR ? null : categoria;
  }

  /** The hex SHA-256 of the prefixes and their categorias: a changed label leaves it as it was. */
  async hash() {
    const content = this.rows
      .map((row) => `${row.prefix}=${row.categoria}`)
      .sort()
      .join("\n");

    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));

    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
}
