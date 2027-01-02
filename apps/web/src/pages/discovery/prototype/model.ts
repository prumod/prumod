import {
  distanceText,
  formatEuros,
  lisbonDateTime,
  warningLabels,
  type ConcursoGroup,
  type ListedLote,
} from "../../../shared/modules/discovery/discovery.js";
import { concursoFields } from "../viewModels/concursoFacts.viewModel.js";
import { LoteCategoriaViewModel } from "../viewModels/loteCategoria.viewModel.js";

export type NovoLote = {
  readonly id: string;
  readonly numero: number;
  readonly obra: string;
  readonly categoria: LoteCategoriaViewModel;
  readonly valor: string | null;
  readonly execucao: string | null;
  readonly local: string | null;
  readonly localCompleto: string;
  readonly distancia: string;
  readonly avisos: readonly string[];
};

export function novoLoteOf(lote: ListedLote, prazoDias: number | null | undefined): NovoLote {
  const { distrito, concelho, freguesia } = lote.place;

  return {
    id: lote.id,
    numero: lote.numero,
    obra: lote.obra,
    categoria: LoteCategoriaViewModel.fromDomain(lote),
    valor: lote.valorCents === null ? null : formatEuros(lote.valorCents),
    execucao: prazoDias === null || prazoDias === undefined ? null : `${prazoDias} dias`,
    local: lote.warnings.includes("variosLocais")
      ? "Vários locais"
      : (freguesia ?? concelho ?? distrito),
    localCompleto: [distrito, concelho, freguesia].filter(Boolean).join(" › "),
    distancia: distanceText(lote),
    avisos: lote.warnings.map((warning) => warningLabels[warning]),
  };
}

const noticeDataOf = (lote: NovoLote) =>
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

function byNoticeData(lotes: readonly NovoLote[]) {
  return [...new Set(lotes.map(noticeDataOf))].map((data) =>
    lotes.filter((lote) => noticeDataOf(lote) === data),
  );
}

export function loteRowsOf(lotes: readonly NovoLote[], groupIdentical: boolean): NovoLote[][] {
  return groupIdentical ? byNoticeData(lotes) : lotes.map((lote) => [lote]);
}

const list = new Intl.ListFormat("pt-PT", { type: "conjunction" });

export function lotesName(lotes: readonly NovoLote[]) {
  const numbers = list.format(lotes.map((lote) => String(lote.numero)));

  return lotes.length === 1 ? `Lote ${numbers}` : `Lotes ${numbers}`;
}

export function identicalNotes(lotes: readonly NovoLote[]) {
  return byNoticeData(lotes)
    .filter((group) => group.length > 1)
    .map((group) => `${lotesName(group)} têm os mesmos dados no anúncio.`);
}

export function listLotesOf(group: ConcursoGroup) {
  return group.lotes.map((lote) => novoLoteOf(lote, group.prototype?.execucaoDias[lote.id]));
}

function execucaoText(days: readonly (number | null)[]) {
  const known = days.filter((each) => each !== null);

  if (known.length === 0) return null;

  const min = Math.min(...known);
  const max = Math.max(...known);
  const range = min === max ? `${min} dias` : `${min}–${max} dias`;

  return known.length === days.length ? range : `${range} (dados parciais)`;
}

export function concursoRowOf(group: ConcursoGroup) {
  const fields = concursoFields(group);
  const field = (label: string) => fields.find((each) => each.label === label)?.value;
  const deadline = group.deadline === null ? null : lisbonDateTime(new Date(group.deadline));
  const [date, time] = deadline?.split(" ") ?? [];
  const { totalCents, count } = group.facts;

  return {
    lotesText: field("Lotes") ?? "",
    entidade: group.prototype?.entidade ?? "",
    entrega: date ?? null,
    hora: time ?? null,
    local: group.facts.multiplePlaces ? "Vários locais" : (field("Concelho") ?? null),
    execucao: execucaoText(Object.values(group.prototype?.execucaoDias ?? {})),
    valor: totalCents !== null ? formatEuros(totalCents) : count === 1 ? null : "Indeterminado",
    avisos: [
      ...new Set(
        group.lotes.flatMap((lote) => lote.warnings.map((warning) => warningLabels[warning])),
      ),
    ],
  };
}
