import { POR_CLASSIFICAR, categorias, type CategoriaOfCpv } from "@prumod/shared/categorias";
import { categoriaFilterLabel } from "./loteFormat.js";

export type CategoriaResolution =
  | { readonly kind: "found"; readonly id: CategoriaOfCpv }
  | { readonly kind: "unknown"; readonly offered: readonly string[] };

/** Lowercase, without accents, with single spaces; NFKD folds ordinal «ª» to «a». */
function fold(name: string): string {
  return name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function keysOf(id: CategoriaOfCpv): string[] {
  if (id === POR_CLASSIFICAR) return ["porclassificar", "por classificar"];

  const found = categorias.find((each) => each.id === id);

  if (found === undefined) return [fold(id)];

  const name = fold(found.name);

  return [
    fold(id),
    `${id}.a`,
    `${id}a`,
    `${id}.a categoria`,
    `${id}a categoria`,
    `categoria ${id}`,
    name,
    `${id}.a ${name}`,
    `${id}a ${name}`,
  ];
}

/**
 * Resolves a categoria name or id against the options offered by the company's alvará plus
 * «Por classificar». Accepts ids («1», «porClassificar»), full filter labels («1.ª Edifícios…»),
 * bare names («Edifícios…»), or ordinal forms («1.ª»). Anything outside the offered set is unknown.
 */
export function resolveCategoria(
  text: string,
  offered: readonly CategoriaOfCpv[],
): CategoriaResolution {
  const wanted = fold(text);

  if (wanted.length === 0) {
    return { kind: "unknown", offered: offered.map(categoriaFilterLabel) };
  }

  for (const id of offered) {
    if (keysOf(id).includes(wanted)) return { kind: "found", id };
  }

  return { kind: "unknown", offered: offered.map(categoriaFilterLabel) };
}
