import { findSubcategoria } from "@prumod/shared/categorias";
import type { CategoriaId, SubcategoriaId } from "@prumod/shared/categorias";
import { ValueObject } from "@prumod/shared/model";

export type AlvaraEntry = { subcategoria: SubcategoriaId; classe: number };

/** The company's alvará: the annex I subcategorias it holds, each with its classe (1 to 9). */
export class Alvara extends ValueObject<{ entries: readonly AlvaraEntry[] }> {
  static of(entries: readonly { subcategoria: string; classe: number }[]) {
    const seen = new Set<string>();

    for (const { subcategoria, classe } of entries) {
      if (findSubcategoria(subcategoria) === undefined)
        throw new RangeError(`Annex I has no subcategoria ${subcategoria}.`);

      if (!Number.isInteger(classe) || classe < 1 || classe > 9)
        throw new RangeError(`The classe is a whole number from 1 to 9: ${classe}.`);

      if (seen.has(subcategoria))
        throw new RangeError(`The alvará lists the subcategoria ${subcategoria} twice.`);

      seen.add(subcategoria);
    }

    // Annex I order: categoria by categoria, and by its number inside the categoria.
    const ordered = entries
      .flatMap(({ subcategoria, classe }) => {
        const found = findSubcategoria(subcategoria);

        return found === undefined ? [] : [{ found, classe }];
      })
      .sort(
        (one, other) =>
          one.found.categoria.localeCompare(other.found.categoria) ||
          one.found.number - other.found.number,
      );

    return new Alvara({
      entries: ordered.map(({ found, classe }) => ({ subcategoria: found.id, classe })),
    });
  }

  static empty() {
    return Alvara.of([]);
  }

  get entries() {
    return this.props.entries;
  }

  /** The categorias in which the alvará has subcategorias, in annex I order. */
  categorias(): CategoriaId[] {
    const ids = new Set<CategoriaId>();

    for (const { subcategoria } of this.props.entries) {
      const found = findSubcategoria(subcategoria);

      if (found !== undefined) ids.add(found.categoria);
    }

    return [...ids].sort();
  }
}
