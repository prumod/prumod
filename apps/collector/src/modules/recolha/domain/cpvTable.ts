import { categoriaOfCpv, cpvPrefixTable, POR_CLASSIFICAR } from "@prumod/shared/categorias";
import type { CategoriaId, CpvPrefixEntry } from "@prumod/shared/categorias";

export class CpvTable {
  constructor(private readonly rows: readonly CpvPrefixEntry[]) {}

  static current() {
    return new CpvTable(cpvPrefixTable);
  }

  categoriaOf(cpv: string | null): CategoriaId | null {
    if (cpv === null) return null;

    const categoria = categoriaOfCpv(cpv, this.rows);

    return categoria === POR_CLASSIFICAR ? null : categoria;
  }

  async hash() {
    const content = this.rows
      .map((row) => `${row.prefix}=${row.categoria}`)
      .sort()
      .join("\n");

    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));

    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
}
