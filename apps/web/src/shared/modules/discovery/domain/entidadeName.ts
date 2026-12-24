import type { EntidadeOption } from "./loteList.js";

export type EntidadeResolution =
  | { readonly kind: "found"; readonly id: string }
  | { readonly kind: "ambiguous"; readonly candidates: readonly EntidadeOption[] }
  | { readonly kind: "unknown"; readonly offered: readonly EntidadeOption[] };

function fold(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function resolveEntidade(
  text: string,
  offered: readonly EntidadeOption[],
): EntidadeResolution {
  const trimmed = text.trim();
  const byId = offered.find((option) => option.id === trimmed);

  if (byId !== undefined) return { kind: "found", id: byId.id };

  const wanted = fold(trimmed);

  if (wanted.length === 0) return { kind: "unknown", offered };

  const exact = offered.filter((option) => fold(option.designacao) === wanted);

  if (exact.length === 1) return { kind: "found", id: exact[0]!.id };

  if (exact.length > 1) return { kind: "ambiguous", candidates: exact };

  const partial = offered.filter((option) => fold(option.designacao).includes(wanted));

  if (partial.length === 1) return { kind: "found", id: partial[0]!.id };

  if (partial.length > 1) return { kind: "ambiguous", candidates: partial };

  return { kind: "unknown", offered };
}
