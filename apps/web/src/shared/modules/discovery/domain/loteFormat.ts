import { POR_CLASSIFICAR, categorias, type CategoriaOfCpv } from "@prumod/shared/categorias";
import type { Estado } from "./estado.js";
import { lisbonDateTime } from "./lisbon.js";
import type { ListedLote, LoteWarning } from "./loteList.js";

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

export function formatEuros(cents: number) {
  return euroFormat.format(cents / 100);
}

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

export function categoriaFilterLabel(categoria: CategoriaOfCpv): string {
  if (categoria === POR_CLASSIFICAR) return "Por classificar";

  const found = categorias.find((each) => each.id === categoria);

  return found === undefined ? "Por classificar" : `${found.id}.ª ${found.name}`;
}

export function portugueseDate(date: string) {
  const [year, month, day] = date.split("-");

  return `${day}/${month}/${year}`;
}

export function prazoText(deadline: string | null) {
  return (
    "Prazo de entrega: " +
    (deadline === null ? "o anúncio remete para a plataforma" : lisbonDateTime(new Date(deadline)))
  );
}

export function distanceText(lote: Pick<ListedLote, "distanceKm" | "pointApproximate">) {
  if (lote.distanceKm === null) return EMPTY;

  return `${lote.pointApproximate ? "≈ " : ""}${lote.distanceKm} km`;
}
