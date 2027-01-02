import {
  distanceText,
  formatEuros,
  warningLabels,
  type ListedLote,
} from "../../../shared/modules/discovery/discovery.js";
import { LoteCategoriaViewModel } from "./loteCategoria.viewModel.js";

export type LoteDisplayViewModel = {
  readonly id: string;
  readonly numero: number;
  readonly obra: string;
  readonly categoria: LoteCategoriaViewModel;
  readonly valor: string | null;
  readonly execucao: string | null;
  readonly local: string | null;
  readonly localCompleto: string;
  readonly distrito: string | null;
  readonly concelho: string | null;
  readonly freguesia: string | null;
  readonly distancia: string;
  readonly avisos: readonly string[];
};

export const LoteDisplayViewModel = {
  fromDomain(lote: ListedLote, prazoExecucaoDias: number | null | undefined): LoteDisplayViewModel {
    const { distrito, concelho, freguesia } = lote.place;

    return {
      id: lote.id,
      numero: lote.numero,
      obra: lote.obra,
      categoria: LoteCategoriaViewModel.fromDomain(lote),
      valor: lote.valorCents === null ? null : formatEuros(lote.valorCents),
      execucao:
        prazoExecucaoDias === null || prazoExecucaoDias === undefined
          ? null
          : `${prazoExecucaoDias} dias`,
      local: lote.warnings.includes("variosLocais")
        ? "Vários locais"
        : (freguesia ?? concelho ?? distrito),
      localCompleto: [distrito, concelho, freguesia].filter(Boolean).join(" › "),
      distrito,
      concelho,
      freguesia,
      distancia: distanceText(lote),
      avisos: lote.warnings.map((warning) => warningLabels[warning]),
    };
  },
};

const noticeDataOf = (lote: LoteDisplayViewModel) =>
  JSON.stringify([
    lote.obra,
    lote.localCompleto,
    lote.distancia,
    lote.valor,
    lote.execucao,
    lote.categoria.nome,
    lote.categoria.origem,
    lote.avisos,
  ]);

export function groupIdenticalLotes<T extends LoteDisplayViewModel>(lotes: readonly T[]): T[][] {
  return [...new Set(lotes.map(noticeDataOf))].map((data) =>
    lotes.filter((lote) => noticeDataOf(lote) === data),
  );
}

const numberList = new Intl.ListFormat("pt-PT", { type: "conjunction" });

export function lotesName(lotes: readonly Pick<LoteDisplayViewModel, "numero">[]): string {
  const numbers = numberList.format(lotes.map((lote) => String(lote.numero)));

  return lotes.length === 1 ? `Lote ${numbers}` : `Lotes ${numbers}`;
}
