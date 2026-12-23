import { POR_CLASSIFICAR, categorias, type CategoriaOfCpv } from "@prumod/shared/categorias";
import type { Estado } from "./estado.js";
import { lisbonDateTime } from "./lisbon.js";
import type { ListedLote, LoteWarning } from "./loteList.js";

// The words that the discovery screen and the assistant both use for a lote and its concurso.

/** The text for a value that the anúncio does not give. */
export const EMPTY = "—";

export const estadoLabels = {
  aberto: "Aberto",
  prazoTerminado: "Prazo terminado",
  prazoNaoIndicado: "Prazo não indicado",
  intencaoCancelamento: "Intenção de cancelamento",
} as const satisfies Record<Estado, string>;

export const warningLabels = {
  variosLocais: "Vários locais",
  localizacaoDesconhecida: "Localização desconhecida",
  valorNaoIndicado: "Valor não indicado no anúncio",
  lotesAlterados: "Lotes alterados no anúncio",
  prazoNaoIndicado: "Prazo de entrega não indicado no anúncio",
} as const satisfies Record<LoteWarning, string>;

const euroFormat = new Intl.NumberFormat("pt-PT", {
  style: "currency",
  currency: "EUR",
  useGrouping: "always",
  trailingZeroDisplay: "stripIfInteger",
});

/** 412000_00 → «412 000 €»; with cents, «412 000,50 €». The decimal text keeps every cent exact. */
export function formatEuros(cents: number) {
  // SAFETY: a whole number followed by «e-2» is a decimal number in text.
  return euroFormat.format(`${cents}e-2` as Intl.StringNumericLiteral);
}

/** A count with its noun: «1 lote», «3 lotes». */
export function plural(count: number, singular: string, pluralWord: string) {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

export function formatCount(count: number) {
  return `${count} ${count === 1 ? "lote" : "lotes"}`;
}

export function categoriaName(categoria: string) {
  if (categoria === POR_CLASSIFICAR) return "Por classificar";

  return categorias.find((each) => each.id === categoria)?.name ?? "Por classificar";
}

/** «1.ª Edifícios e património construído», or «Por classificar»: the label the categoria filter shows. */
export function categoriaFilterLabel(categoria: CategoriaOfCpv): string {
  if (categoria === POR_CLASSIFICAR) return "Por classificar";

  const found = categorias.find((each) => each.id === categoria);

  return found === undefined ? "Por classificar" : `${found.id}.ª ${found.name}`;
}

/** «2026-12-02» → «02/12/2026». */
export function portugueseDate(date: string) {
  const [year, month, day] = date.split("-");

  return `${day}/${month}/${year}`;
}

/** The delivery deadline of a concurso in the listing, on Lisbon's clocks. */
export function prazoText(deadline: string | null) {
  return (
    "Prazo de entrega: " +
    (deadline === null ? "o anúncio remete para a plataforma" : lisbonDateTime(new Date(deadline)))
  );
}

/** «4 km», or «≈ 23 km» when the lote's point is the concelho's; the dash when it has no point. */
export function distanceText(lote: Pick<ListedLote, "distanceKm" | "pointApproximate">) {
  if (lote.distanceKm === null) return EMPTY;

  return `${lote.pointApproximate ? "≈ " : ""}${lote.distanceKm} km`;
}
