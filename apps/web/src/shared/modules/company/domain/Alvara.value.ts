import { findSubcategoria } from "@prumod/shared/categorias";
import type { CategoriaId, SubcategoriaId } from "@prumod/shared/categorias";
import { err, Exception, ok, Value } from "@prumod/shared/model";

export class DuplicateSubcategoria extends Exception("DuplicateSubcategoria")<{
  message: string;
  subcategoria: string;
}> {
  constructor(subcategoria: string) {
    super({
      subcategoria,
      message: `The alvará lists the subcategoria ${subcategoria} twice.`,
    });
  }
}

export class InvalidClasse extends Exception("InvalidClasse")<{ message: string; classe: number }> {
  constructor(classe: number) {
    super({ classe, message: `The classe is a whole number from 1 to 9: ${classe}.` });
  }
}

export class UnknownSubcategoria extends Exception("UnknownSubcategoria")<{
  message: string;
  subcategoria: string;
}> {
  constructor(subcategoria: string) {
    super({ subcategoria, message: `Annex I has no subcategoria ${subcategoria}.` });
  }
}

export type AlvaraEntry = { subcategoria: SubcategoriaId; classe: number };

/** One person's edit of an alvará: the entries they were shown, and the entries they want. */
export type AlvaraEdit = {
  readonly before: readonly AlvaraEntry[];
  readonly after: readonly AlvaraEntry[];
};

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

  /** What an edit changes: the subcategorias it takes out, and the entries it adds or reclassifies. */
  changesOf({ before, after }: AlvaraEdit) {
    const wanted = new Set(after.map((entry) => entry.subcategoria));
    const shown = new Map(before.map((entry) => [entry.subcategoria, entry.classe]));

    return {
      removed: before.map((entry) => entry.subcategoria).filter((id) => !wanted.has(id)),
      set: after.filter((entry) => shown.get(entry.subcategoria) !== entry.classe),
    };
  },

  /**
   * The alvará with only what the edit changes. The entries that another person changed since the
   * edit's author was shown the alvará stay, unless the edit changes the same subcategoria.
   */
  edited(alvara: Alvara, edit: AlvaraEdit): Alvara {
    const { removed, set } = Alvara.changesOf(edit);
    const touched = new Set([...removed, ...set.map((entry) => entry.subcategoria)]);

    return Alvara.make([
      ...alvara.entries.filter((entry) => !touched.has(entry.subcategoria)),
      ...set,
    ]);
  },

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
