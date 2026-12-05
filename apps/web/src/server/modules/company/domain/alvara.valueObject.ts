import { findSubcategoria } from "@prumod/shared/categorias";
import type { CategoriaId, SubcategoriaId } from "@prumod/shared/categorias";
import { err, ok, Value } from "@prumod/shared/model";
import { DuplicateSubcategoria } from "./duplicateSubcategoria.exception.js";
import { InvalidClasse } from "./invalidClasse.exception.js";
import { UnknownSubcategoria } from "./unknownSubcategoria.exception.js";

export type AlvaraEntry = { subcategoria: SubcategoriaId; classe: number };

/** The company's alvará. Its value is the canonical text, such as «1.2:4 2.1:3». */
export type Alvara = Value<"Alvara", string, { entries: readonly AlvaraEntry[] }>;

export const Alvara = {
  make: Value.make<Alvara>()<
    readonly { subcategoria: string; classe: number }[],
    UnknownSubcategoria | InvalidClasse | DuplicateSubcategoria
  >((input) => {
    const seen = new Set<string>();

    for (const { subcategoria, classe } of input) {
      if (findSubcategoria(subcategoria) === undefined)
        return err(new UnknownSubcategoria(subcategoria));

      if (!Number.isInteger(classe) || classe < 1 || classe > 9)
        return err(new InvalidClasse(classe));

      if (seen.has(subcategoria)) return err(new DuplicateSubcategoria(subcategoria));

      seen.add(subcategoria);
    }

    // Annex I order: categoria by categoria, and by its number inside the categoria.
    const entries: AlvaraEntry[] = input
      .flatMap(({ subcategoria, classe }) => {
        const found = findSubcategoria(subcategoria);

        return found === undefined ? [] : [{ found, classe }];
      })
      .sort(
        (one, other) =>
          one.found.categoria.localeCompare(other.found.categoria) ||
          one.found.number - other.found.number,
      )
      .map(({ found, classe }) => ({ subcategoria: found.id, classe }));

    return ok({
      value: entries.map(({ subcategoria, classe }) => `${subcategoria}:${classe}`).join(" "),
      entries,
    });
  }),

  empty: () => Alvara.make([]),

  /** The categorias in which the alvará has subcategorias, in annex I order. */
  categorias(alvara: Alvara): CategoriaId[] {
    const ids = new Set<CategoriaId>();

    for (const { subcategoria } of alvara.entries) {
      const found = findSubcategoria(subcategoria);

      if (found !== undefined) ids.add(found.categoria);
    }

    return [...ids].sort();
  },
};
