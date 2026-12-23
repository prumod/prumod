import { POR_CLASSIFICAR, categorias, type CategoriaOfCpv } from "@prumod/shared/categorias";
import { categoriaFilterLabel } from "./loteFormat.js";

export type CategoriaResolution =
  | { readonly kind: "found"; readonly id: CategoriaOfCpv }
  | { readonly kind: "unknown"; readonly offered: readonly string[] };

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
