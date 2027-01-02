import type { ReactNode } from "react";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { LoteLabel } from "./readingPrototypeChips.js";
import {
  CleanFiveDelivery,
  CleanFiveEntity,
  CleanFourColumns,
  CleanSixColumns,
  CleanThreeColumns,
} from "./readingPrototypeColumns.js";
import {
  TableLayer1,
  TableLayer2,
  TableLayer3,
  TableLayer4,
  TableLayer5,
  TableLayer5Altered,
  TableLayer6,
  TableLayer6Altered,
  TableLayer6Domain,
} from "./readingPrototypeLayers.js";
import {
  CollapsedLotes,
  GazetteLinedCollapsedLotes,
  LinedCollapsedLotes,
  LinedList,
} from "./readingPrototypeLined.js";
import {
  Changed,
  DetailRow,
  OpenButton,
  Subtitle,
  TableList,
  entryAnchor,
  joined,
  lotesOf,
  monthOf,
} from "./readingPrototypeLists.js";
import type { Entry, TableProps } from "./readingPrototypeLists.js";
import {
  alterationsOf,
  amountOf,
  deadlineOf,
  durationOf,
  factOf,
  loteGroupsOf,
  placeOf,
  stated,
} from "./readingPrototypeShapes.js";
import type { LoteGroup } from "./readingPrototypeShapes.js";
import {
  ChevronLotes,
  ChipLotes,
  CornerStates,
  GutterLotes,
  HeaderOpenAllLotes,
  MutedIconStates,
  PillLotes,
  StripLotes,
  WordedStates,
  AlignedIconStates,
  HangingIconStates,
  InlineIconStates,
  InlineRegularIconStates,
  LeadingIconStates,
} from "./readingPrototypeQuiet.js";
import {
  ContextualIcons,
  ExplainedIcons,
  IconGutter,
  SteadyFiveColumns,
  SteadySevenColumns,
  PageScrollFiveColumns,
  PageScrollSevenColumns,
  TopScrollFiveColumns,
  TopScrollSevenColumns,
} from "./readingPrototypeRefined.js";
import {
  NameAboveSheet,
  NarrowNameSheet,
  PairedSheet,
  SheetTable,
  ShrinkingNameSheet,
  SteadySheet,
  deliveryText,
  rowTone,
} from "./readingPrototypeSheets.js";

const card = "rounded-lg border border-line bg-panel";

const head = "sticky top-0 z-10 bg-panel2 py-2 text-xs font-semibold text-muted";

const missing = <span className="font-normal text-muted">Não indicado</span>;

function Meta({
  concurso,
  parts,
}: {
  concurso: PrototypeConcurso;
  parts: readonly (string | undefined)[];
}) {
  return (
    <p className="m-0 mt-1 max-w-none text-xs text-muted wrap-anywhere">
      <Changed concurso={concurso} />
      {alterationsOf(concurso).length > 0 ? " · " : null}
      {joined(parts)}
    </p>
  );
}

function deliveryOrder({ concurso }: Entry) {
  return deadlineOf(concurso)?.order ?? Infinity;
}

function valueOrder({ concurso }: Entry) {
  return amountOf(concurso.valor) ?? -1;
}

function FullTitleTable({ entries, onOpen, selected = [], detail }: TableProps) {
  const cell = "border-0 pt-0 pb-4 align-top @max-2xl:p-0";
  const label = "block text-xs text-muted @2xl:hidden";

  return (
    <div className={`@container ${card}`}>
      <table className="table-fixed text-sm @max-2xl:block">
        <thead className="@max-2xl:hidden">
          <tr>
            {["Entrega", "Valor", "Execução", "Concelho"].map((name) => (
              <th key={name} scope="col" className={`first:rounded-tl-lg first:pl-4 ${head}`}>
                {name}
              </th>
            ))}
            <th scope="col" className={`w-[36%] rounded-tr-lg pr-4 ${head}`}>
              Entidade adjudicante
            </th>
          </tr>
        </thead>
        {entries.map((entry) => {
          const { concurso } = entry;

          return [
            <tbody
              key={entry.index}
              id={entryAnchor(entry.index)}
              aria-current={selected.includes(entry.index) || undefined}
              className={`relative border-b border-line @max-2xl:block @max-2xl:p-4 ${rowTone(selected, entry.index)}`}
            >
              <tr className="@max-2xl:block">
                <th
                  scope="rowgroup"
                  colSpan={5}
                  className="border-0 px-4 pt-4 pb-2 font-normal @max-2xl:block @max-2xl:p-0"
                >
                  <OpenButton entry={entry} onOpen={onOpen} className="text-base leading-snug" />
                  <Subtitle concurso={concurso} className="" />
                  {lotesOf(concurso) || alterationsOf(concurso).length > 0 ? (
                    <Meta concurso={concurso} parts={[lotesOf(concurso)]} />
                  ) : null}
                </th>
              </tr>
              <tr className="@max-2xl:mt-3 @max-2xl:grid @max-2xl:grid-cols-2 @max-2xl:gap-x-4 @max-2xl:gap-y-2">
                <td className={`pl-4 tabular-nums ${cell}`}>
                  <span className={label}>Entrega</span>
                  {deliveryText(concurso) ?? missing}
                </td>
                <td className={`font-semibold tabular-nums ${cell}`}>
                  <span className={`font-normal ${label}`}>Valor</span>
                  {stated(concurso.valor) ?? missing}
                </td>
                <td className={`tabular-nums ${cell}`}>
                  <span className={label}>Execução</span>
                  {durationOf(concurso) ?? missing}
                </td>
                <td className={cell}>
                  <span className={label}>Concelho</span>
                  {stated(concurso.concelho) ?? "Vários locais"}
                </td>
                <td className={`pr-4 @max-2xl:col-span-2 ${cell}`}>
                  <span className={label}>Entidade adjudicante</span>
                  {factOf(concurso, "Entidade adjudicante") ?? missing}
                </td>
              </tr>
            </tbody>,
            detail && entry.index === selected[0] ? (
              <tbody key="detail" className="@max-2xl:block">
                <DetailRow columns={5}>{detail}</DetailRow>
              </tbody>
            ) : null,
          ];
        })}
      </table>
    </div>
  );
}

function MonthTable({ entries, onOpen, selected = [], detail }: TableProps) {
  const sorted = entries.toSorted((a, b) => deliveryOrder(a) - deliveryOrder(b));

  return (
    <div className={`@container ${card}`}>
      <table className="table-fixed text-sm @max-2xl:block">
        <thead className="@max-2xl:hidden">
          <tr>
            <th scope="col" className={`w-20 rounded-tl-lg pl-4 ${head}`}>
              Dia
            </th>
            <th scope="col" className={head}>
              Obra
            </th>
            <th
              scope="col"
              className={`w-34 rounded-tr-lg pr-4 text-right @max-2xl:hidden ${head}`}
            >
              Valor
            </th>
          </tr>
        </thead>
        {[...new Set(sorted.map(monthOf))].map((month) => {
          const inside = sorted.filter((entry) => monthOf(entry) === month);

          return (
            <tbody key={month} className="@max-2xl:block">
              <tr className="@max-2xl:block">
                <th
                  scope="rowgroup"
                  colSpan={3}
                  className="border-b-2 border-b-fg px-4 pt-6 pb-2 text-base font-semibold @max-2xl:block"
                >
                  <span className="flex items-baseline justify-between gap-4">
                    <span className="first-letter:uppercase">{month}</span>
                    <span className="text-xs font-normal text-muted">
                      {inside.length === 1 ? "1 entrega" : `${inside.length} entregas`}
                    </span>
                  </span>
                </th>
              </tr>
              {inside.map((entry) => {
                const { concurso } = entry;
                const deadline = deadlineOf(concurso);

                return [
                  <tr
                    key={entry.index}
                    id={entryAnchor(entry.index)}
                    aria-current={selected.includes(entry.index) || undefined}
                    className={`relative @max-2xl:grid @max-2xl:grid-cols-[4.75rem_minmax(0,1fr)] ${rowTone(selected, entry.index)}`}
                  >
                    <td className="pl-4 align-top whitespace-nowrap">
                      <span className="block text-xl leading-none font-semibold tabular-nums">
                        {deadline?.day ?? "—"}
                      </span>
                      <span className="mt-1 block text-xs text-muted">{deadline?.weekday}</span>
                      <span className="block text-xs text-muted tabular-nums">
                        {deadline?.time}
                      </span>
                    </td>
                    <td className="pr-4 align-top @2xl:pr-2">
                      <OpenButton entry={entry} onOpen={onOpen} className="line-clamp-3" />
                      <Subtitle concurso={concurso} className="line-clamp-1" />
                      <p className="m-0 mt-1 font-semibold tabular-nums @2xl:hidden">
                        {stated(concurso.valor) ?? missing}
                      </p>
                      <Meta
                        concurso={concurso}
                        parts={[
                          stated(concurso.concelho) ?? "Vários locais",
                          durationOf(concurso),
                          lotesOf(concurso),
                        ]}
                      />
                    </td>
                    <td className="pr-4 text-right align-top font-semibold whitespace-nowrap tabular-nums @max-2xl:hidden">
                      {stated(concurso.valor) ?? missing}
                    </td>
                  </tr>,
                  entry.index === selected[0] ? (
                    <DetailRow key="detail" columns={3}>
                      {detail}
                    </DetailRow>
                  ) : null,
                ];
              })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

function FiguresTable({ entries, onOpen, selected = [], detail }: TableProps) {
  const cell = "align-top whitespace-nowrap tabular-nums @max-2xl:border-0 @max-2xl:p-0";

  return (
    <div className={`@container ${card}`}>
      <table className="text-sm @max-2xl:block">
        <thead className="@max-2xl:hidden">
          <tr>
            <th
              scope="col"
              aria-sort="descending"
              className={`rounded-tl-lg pl-4 text-right ${head}`}
            >
              Valor ↓
            </th>
            <th scope="col" className={`text-right ${head}`}>
              Execução
            </th>
            <th scope="col" className={`text-right ${head}`}>
              Entrega
            </th>
            <th scope="col" className={`rounded-tr-lg pr-4 pl-6 ${head}`}>
              Obra
            </th>
          </tr>
        </thead>
        <tbody className="@max-2xl:block">
          {entries
            .toSorted((a, b) => valueOrder(b) - valueOrder(a))
            .map((entry) => {
              const { concurso } = entry;

              return [
                <tr
                  key={entry.index}
                  id={entryAnchor(entry.index)}
                  aria-current={selected.includes(entry.index) || undefined}
                  className={`relative @max-2xl:flex @max-2xl:flex-wrap @max-2xl:items-baseline @max-2xl:gap-x-4 @max-2xl:gap-y-1.5 @max-2xl:border-b @max-2xl:border-line @max-2xl:p-4 ${rowTone(selected, entry.index)}`}
                >
                  <td className={`pl-4 text-right text-lg leading-6 font-semibold ${cell}`}>
                    {stated(concurso.valor) ?? <span className="text-sm">{missing}</span>}
                  </td>
                  <td className={`text-right leading-6 ${cell}`}>{durationOf(concurso) ?? "—"}</td>
                  <td className={`text-right leading-6 ${cell}`}>
                    {deliveryText(concurso) ?? "—"}
                  </td>
                  <td className="w-full pr-4 pl-6 align-top @max-2xl:border-0 @max-2xl:p-0">
                    <OpenButton
                      entry={entry}
                      onOpen={onOpen}
                      className="line-clamp-2 leading-6 font-normal!"
                    />
                    <Subtitle concurso={concurso} className="line-clamp-1 text-muted" />
                    <Meta
                      concurso={concurso}
                      parts={[stated(concurso.concelho) ?? "Vários locais", lotesOf(concurso)]}
                    />
                  </td>
                </tr>,
                entry.index === selected[0] ? (
                  <DetailRow key="detail" columns={4}>
                    {detail}
                  </DetailRow>
                ) : null,
              ];
            })}
        </tbody>
      </table>
    </div>
  );
}

function LoteCells({
  place,
  duration,
  value,
}: {
  place: string | undefined;
  duration: string | undefined;
  value: ReactNode;
}) {
  const cell = "border-0 py-1.5 align-top @max-2xl:p-0";

  return (
    <>
      <td className={`min-w-32 ${cell}`}>{place ?? "Vários locais"}</td>
      <td className={`text-right whitespace-nowrap tabular-nums ${cell}`}>{duration ?? "—"}</td>
      <td
        className={`pr-4 text-right whitespace-nowrap tabular-nums @max-2xl:col-span-2 @max-2xl:text-left ${cell}`}
      >
        {value}
      </td>
    </>
  );
}

function LotesTable({ entries, onOpen, selected = [], detail }: TableProps) {
  const row = "@max-2xl:grid @max-2xl:grid-cols-[minmax(0,1fr)_auto] @max-2xl:gap-x-4";

  return (
    <div className={`@container ${card}`}>
      <table className="text-sm @max-2xl:block">
        <thead className="@max-2xl:hidden">
          <tr>
            <th scope="col" className={`rounded-tl-lg pl-4 ${head}`}>
              Obra e lotes
            </th>
            <th scope="col" className={head}>
              Local
            </th>
            <th scope="col" className={`text-right ${head}`}>
              Execução
            </th>
            <th scope="col" className={`rounded-tr-lg pr-4 text-right ${head}`}>
              Valor
            </th>
          </tr>
        </thead>
        {entries.map((entry) => {
          const { concurso } = entry;
          const groups = concurso.lotes.length > 1 ? loteGroupsOf(concurso) : [];

          return [
            <tbody
              key={entry.index}
              id={entryAnchor(entry.index)}
              aria-current={selected.includes(entry.index) || undefined}
              className={`relative border-b border-line @max-2xl:block @max-2xl:p-4 ${rowTone(selected, entry.index)}`}
            >
              <tr className={row}>
                <th
                  scope="rowgroup"
                  className="w-full border-0 pt-3 pb-1.5 pl-4 align-top font-normal @max-2xl:col-span-2 @max-2xl:p-0"
                >
                  <OpenButton entry={entry} onOpen={onOpen} className="line-clamp-2" />
                  <Subtitle concurso={concurso} className="line-clamp-1" />
                  <Meta
                    concurso={concurso}
                    parts={[
                      `Entrega ${deliveryText(concurso) ?? "não indicada"}`,
                      lotesOf(concurso),
                    ]}
                  />
                </th>
                <LoteCells
                  place={stated(concurso.concelho)}
                  duration={durationOf(concurso)}
                  value={<span className="font-semibold">{stated(concurso.valor) ?? missing}</span>}
                />
              </tr>
              {groups.map((group) => (
                <tr
                  key={group.name}
                  className={`text-xs @max-2xl:mt-2 @max-2xl:border-l-2 @max-2xl:border-line @max-2xl:pl-3 ${row}`}
                >
                  <th
                    scope="row"
                    className="border-0 py-1.5 pl-9 align-top font-normal @max-2xl:col-span-2 @max-2xl:p-0"
                  >
                    <span className="text-muted">{group.name}</span>{" "}
                    {group.description ??
                      (groups.length === 1 ? "sem diferenças no anúncio" : "sem descrição própria")}
                  </th>
                  <LoteCells
                    place={stated(group.lote.freguesia) ?? placeOf(group.lote)}
                    duration={stated(group.lote.prazo)}
                    value={stated(group.lote.valor) ?? missing}
                  />
                </tr>
              ))}
            </tbody>,
            detail && entry.index === selected[0] ? (
              <tbody key="detail" className="@max-2xl:block">
                <DetailRow columns={4}>{detail}</DetailRow>
              </tbody>
            ) : null,
          ];
        })}
      </table>
    </div>
  );
}

function loteText(concurso: PrototypeConcurso, group: LoteGroup) {
  if (concurso.lotes.length === 1) return group.description ?? "A obra toda, sem divisão em lotes";

  if (group.numbers.length === 1) return group.description ?? "Sem descrição própria";

  return [`${group.numbers.length} lotes iguais nos dados do anúncio`, group.description]
    .filter(Boolean)
    .join(": ");
}

function LoteBlocksTable({ entries, onOpen, selected = [], detail }: TableProps) {
  const cell =
    "border-0 border-t border-line py-2 align-top @max-2xl:border-0 @max-2xl:p-0 @2xl:[tr:last-child>&]:border-b";

  return (
    <div className="@container">
      <table className="block text-xs @2xl:table @2xl:border-separate @2xl:border-spacing-0">
        <thead className="@max-2xl:hidden">
          <tr>
            <th scope="col" className={`w-28 pl-4 ${head}`}>
              Lote
            </th>
            <th scope="col" className={head}>
              Obra do lote
            </th>
            <th scope="col" className={head}>
              Local
            </th>
            <th scope="col" className={`text-right ${head}`}>
              Execução
            </th>
            <th scope="col" className={`pr-4 text-right ${head}`}>
              Valor do lote
            </th>
          </tr>
        </thead>
        {entries.map((entry) => {
          const { concurso } = entry;
          const several = concurso.lotes.length > 1;
          const current = selected.includes(entry.index);

          return [
            <tbody
              key={entry.index}
              id={entryAnchor(entry.index)}
              aria-current={current || undefined}
              className="group relative block pt-4 @2xl:table-row-group"
            >
              <tr className="block @2xl:table-row">
                <th
                  scope="rowgroup"
                  colSpan={5}
                  className="block border-0 p-0 font-normal @2xl:table-cell @2xl:pt-4"
                >
                  <div
                    className={`rounded-t-lg border border-b-2 border-line border-b-fg px-4 py-3 text-sm ${current ? "bg-accent-soft" : "bg-panel2"}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 @2xl:flex-nowrap">
                      <OpenButton entry={entry} onOpen={onOpen} className="line-clamp-2" />
                      <span className="shrink-0 font-semibold tabular-nums">
                        {several ? <span className="font-normal text-muted">Total </span> : null}
                        {stated(concurso.valor) ?? missing}
                      </span>
                    </div>
                    <p className="m-0 mt-1 max-w-none text-xs text-muted">
                      <span className="font-semibold text-fg">
                        {several ? `${concurso.lotes.length} lotes` : "Lote único"}
                      </span>
                      {" · "}
                      <Changed concurso={concurso} />
                      {alterationsOf(concurso).length > 0 ? " · " : null}
                      {joined([
                        `Entrega ${deliveryText(concurso) ?? "não indicada"}`,
                        factOf(concurso, "Entidade adjudicante"),
                      ])}
                    </p>
                  </div>
                </th>
              </tr>
              {loteGroupsOf(concurso).map((group) => (
                <tr
                  key={group.name}
                  className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-x border-b border-line bg-panel px-4 py-3 group-hover:bg-panel2 @2xl:table-row"
                >
                  <th
                    scope="row"
                    className={`font-normal @max-2xl:col-span-2 @2xl:border-l @2xl:pl-4 ${cell}`}
                  >
                    {several ? (
                      <div className="min-w-24">
                        <LoteLabel numbers={group.numbers} />
                      </div>
                    ) : (
                      <span className="text-muted">Lote único</span>
                    )}
                  </th>
                  <td className={`@max-2xl:col-span-2 ${cell}`}>
                    <span className="line-clamp-3">{loteText(concurso, group)}</span>
                  </td>
                  <td className={`@max-2xl:col-span-2 @2xl:w-36 ${cell}`}>
                    {stated(group.lote.freguesia) ?? placeOf(group.lote) ?? "Vários locais"}
                  </td>
                  <td className={`whitespace-nowrap tabular-nums @2xl:text-right ${cell}`}>
                    <span className="text-muted @2xl:hidden">Execução </span>
                    {stated(group.lote.prazo) ?? "—"}
                  </td>
                  <td
                    className={`text-right font-semibold whitespace-nowrap tabular-nums @2xl:border-r @2xl:pr-4 ${cell}`}
                  >
                    {stated(group.lote.valor) ?? missing}
                  </td>
                </tr>
              ))}
            </tbody>,
            detail && entry.index === selected[0] ? (
              <tbody key="detail" className="block @2xl:table-row-group">
                <DetailRow columns={5}>{detail}</DetailRow>
              </tbody>
            ) : null,
          ];
        })}
      </table>
    </div>
  );
}

export const tables = {
  T9a3e: {
    name: "T9a3d com ícones de tamanho normal",
    mark: "liked",
    Table: InlineRegularIconStates,
  },
  T9a3d: { name: "Ícones como parte do texto", mark: "rest", Table: InlineIconStates },
  T9a3c: {
    name: "T9a3b sem ocupar espaço, ícone na margem",
    mark: "rest",
    Table: HangingIconStates,
  },
  T9a3b: {
    name: "T9a3 com cores, ícone colado antes do valor",
    mark: "rest",
    Table: LeadingIconStates,
  },
  T9a3a: {
    name: "T9a3 com cores e ícones sempre alinhados",
    mark: "rest",
    Table: AlignedIconStates,
  },
  T9a1: {
    name: "Estado: sem ícones, data esbatida e uma palavra na linha pequena",
    mark: "rest",
    Table: WordedStates,
  },
  T9a2: { name: "Estado: canto marcado na célula", mark: "rest", Table: CornerStates },
  T9a3: { name: "Estado: ícones pequenos e cinzentos", mark: "liked", Table: MutedIconStates },
  T9a4: { name: "Lotes: só uma seta ao lado do título", mark: "rest", Table: ChevronLotes },
  T9a5: { name: "Lotes: seta numa margem à esquerda", mark: "rest", Table: GutterLotes },
  T9a6: {
    name: "Lotes: contador redondo na linha da entidade",
    mark: "rest",
    Table: PillLotes,
  },
  T9a7: { name: "Lotes: faixa fina por baixo da linha", mark: "rest", Table: StripLotes },
  T9a8: { name: "Lotes: os números dos lotes são o botão", mark: "rest", Table: ChipLotes },
  T9a9: {
    name: "Lotes: «abrir todos» discreto no cabeçalho",
    mark: "rest",
    Table: HeaderOpenAllLotes,
  },
  T9a: { name: "Ícones no sítio certo", mark: "liked", Table: ContextualIcons },
  T9d2: { name: "A página desliza, 5 colunas", mark: "rest", Table: PageScrollFiveColumns },
  T9e2: { name: "A página desliza, 7 colunas", mark: "rest", Table: PageScrollSevenColumns },
  T9b: { name: "Coluna de estado à esquerda", mark: "rest", Table: IconGutter },
  T9c: { name: "Ícones clicáveis com detalhe", mark: "rest", Table: ExplainedIcons },
  T9d1: { name: "T9d com barra de deslizar no topo", mark: "rest", Table: TopScrollFiveColumns },
  T9d: { name: "Nome estável, 5 colunas", mark: "rest", Table: SteadyFiveColumns },
  T9e1: { name: "T9e com barra de deslizar no topo", mark: "rest", Table: TopScrollSevenColumns },
  T9e: { name: "Nome estável, 7 colunas", mark: "rest", Table: SteadySevenColumns },
  T8a: {
    name: "4 colunas limpas (T7b + setas + ícone alterado)",
    mark: "liked",
    Table: CleanFourColumns,
  },
  T8b: { name: "5 colunas (+ Entrega separada)", mark: "liked", Table: CleanFiveDelivery },
  T8c: {
    name: "5 colunas (+ Entidade separada, Obra só título)",
    mark: "rest",
    Table: CleanFiveEntity,
  },
  T8d: {
    name: "3 colunas compactas (Obra | Entrega e local | Valor e prazo)",
    mark: "rest",
    Table: CleanThreeColumns,
  },
  T8e: {
    name: "6 colunas (Obra | Entidade | Entrega | Local | Execução | Valor)",
    mark: "rest",
    Table: CleanSixColumns,
  },
  T7b: { name: "Camada 2: + linhas entre colunas", mark: "rest", Table: TableLayer2 },
  T6c: { name: "T6b com linhas entre colunas", mark: "rest", Table: LinedCollapsedLotes },
  T6b: { name: "Lotes fechados, abrem com botão", mark: "rest", Table: CollapsedLotes },
  T1a: { name: "T1 com linhas entre colunas", mark: "rest", Table: LinedList },
  T5e: { name: "Folha estável, nome largo ou estreito", mark: "rest", Table: SteadySheet },
  T1: { name: "Tabela (L1)", mark: "rest", Table: TableList },
  T5: { name: "Folha de cálculo", mark: "rest", Table: SheetTable },
  T6: { name: "Lotes à vista", mark: "rest", Table: LotesTable },
  T6d: {
    name: "T6c estilo Diário da República na obra",
    mark: "rest",
    Table: GazetteLinedCollapsedLotes,
  },
  T7a: { name: "Camada 1: tabela base (4 colunas)", mark: "rest", Table: TableLayer1 },
  T7c: { name: "Camada 3: + cabeçalho Diário da República", mark: "rest", Table: TableLayer3 },
  T7d: { name: "Camada 4: + emitente e entrega", mark: "rest", Table: TableLayer4 },
  T7e: { name: "Camada 5: + selo de alteração", mark: "rest", Table: TableLayer5 },
  T7e1: {
    name: "Camada 5 (corrigida): + selo Alterado (concurso)",
    mark: "rest",
    Table: TableLayer5Altered,
  },
  T7f: { name: "Camada 6: + lotes expansíveis (= T6d)", mark: "rest", Table: TableLayer6 },
  T7f1: {
    name: "Camada 6 (corrigida): + lotes expansíveis e Alterado",
    mark: "rest",
    Table: TableLayer6Altered,
  },
  T7g: {
    name: "T7f1 com vocabulário de concurso (GLOSSARY)",
    mark: "rest",
    Table: TableLayer6Domain,
  },
  T2: { name: "Título inteiro", mark: "rest", Table: FullTitleTable },
  T3: { name: "Por mês de entrega", mark: "rest", Table: MonthTable },
  T4: { name: "Números primeiro", mark: "rest", Table: FiguresTable },
  T5a: { name: "Folha, nome estreito em várias linhas", mark: "rest", Table: NarrowNameSheet },
  T5b: { name: "Folha, nome por cima da linha", mark: "rest", Table: NameAboveSheet },
  T5c: { name: "Folha, nome encolhe ao deslizar", mark: "rest", Table: ShrinkingNameSheet },
  T5d: { name: "Folha, dois dados por coluna", mark: "rest", Table: PairedSheet },
  T6a: { name: "Lotes em blocos", mark: "rest", Table: LoteBlocksTable },
} as const;
