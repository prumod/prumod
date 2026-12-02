import { POR_CLASSIFICAR, categorias } from "@prumod/shared/categorias";
import type { Estado } from "./estado.js";
import { lisbonDateTime } from "./lisbon.js";
import type { LoteList, LoteWarning } from "./loteList.js";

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
} as const satisfies Record<LoteWarning, string>;

export type LoteRow = {
  numero: number;
  obra: string;
  categoria: string;
  valor: string;
  distrito: string;
  concelho: string;
  freguesia: string;
  distancia: string;
  avisos: string[];
};

export type ConcursoGroupView = {
  concursoId: string;
  titulo: string;
  estado: string;
  prazo: string;
  lotes: LoteRow[];
};

export type LoteTable = {
  /** «3 lotes». */
  count: string;
  groups: ConcursoGroupView[];
  /** The one message of an empty table; null when there are lotes. */
  empty: string | null;
};

const EMPTY = "—";

/** 412000_00 → «412 000 €»; with cents, «412 000,50 €». */
export function formatEuros(cents: number) {
  const euros = Math.trunc(cents / 100);
  const rest = cents % 100;
  const grouped = String(euros).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

  return `${grouped}${rest === 0 ? "" : "," + String(rest).padStart(2, "0")} €`;
}

export function formatCount(count: number) {
  return `${count} ${count === 1 ? "lote" : "lotes"}`;
}

function categoriaName(categoria: string) {
  if (categoria === POR_CLASSIFICAR) return "Por classificar";

  return categorias.find((each) => each.id === categoria)?.name ?? "Por classificar";
}

/** The Portuguese text of the table that the discovery page draws. */
export function presentLoteList(list: LoteList): LoteTable {
  return {
    count: formatCount(list.count),
    empty: list.count === 0 ? "Não há concursos para mostrar" : null,
    groups: list.groups.map((group) => ({
      concursoId: group.concursoId,
      titulo: group.titulo,
      estado: estadoLabels[group.estado],
      prazo:
        "Prazo de entrega: " +
        (group.deadline === null
          ? "o anúncio remete para a plataforma"
          : lisbonDateTime(new Date(group.deadline))),
      lotes: group.lotes.map((lote) => ({
        numero: lote.numero,
        obra: lote.obra,
        categoria: categoriaName(lote.categoria),
        valor: lote.valorCents === null ? EMPTY : formatEuros(lote.valorCents),
        distrito: lote.place.distrito ?? EMPTY,
        concelho: lote.place.concelho ?? EMPTY,
        freguesia: lote.place.freguesia ?? EMPTY,
        distancia:
          lote.distanceKm === null
            ? EMPTY
            : `${lote.pointApproximate ? "≈ " : ""}${lote.distanceKm} km`,
        avisos: lote.warnings.map((warning) => warningLabels[warning]),
      })),
    })),
  };
}
