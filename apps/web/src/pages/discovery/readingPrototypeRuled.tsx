import type { ReactNode } from "react";
import { LoteLabel } from "./readingPrototypeChips.js";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { loteGroupsOf } from "./readingPrototypeShapes.js";
import {
  AnuncioLink,
  AnuncioReason,
  SheetHeading,
  Title,
  Warnings,
  noticeFactsOf,
  notStated,
  splitFieldsOf,
} from "./readingPrototypeUnits.js";
import type { UnitProps } from "./readingPrototypeUnits.js";

export function RuledRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] border-b border-line @xl:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="border-r border-line py-2.5 pr-3 text-muted">{label}</dt>
      <dd className="m-0 min-w-0 py-2.5 pl-4 font-medium wrap-anywhere">{children}</dd>
    </div>
  );
}

function commonFactsOf(concurso: PrototypeConcurso) {
  return splitFieldsOf(concurso).common.map((field) => ({
    label:
      concurso.lotes.length > 1 && field.label === "Valor" ? "Valor de cada lote" : field.label,
    value: (
      <>
        {field.read(concurso.lotes[0]) ?? notStated}
        {field.label === "Local" ? <Warnings lote={concurso.lotes[0]} /> : null}
      </>
    ),
  }));
}

export function RuledFacts({ concurso }: UnitProps) {
  return (
    <>
      <SheetHeading>
        {concurso.lotes.length > 1 ? "Igual em todos os lotes" : "Dados do concurso"}
      </SheetHeading>
      <dl className="m-0 text-sm">
        {[...noticeFactsOf(concurso), ...commonFactsOf(concurso)].map((fact) => (
          <RuledRow key={fact.label} label={fact.label}>
            {fact.value ?? notStated}
          </RuledRow>
        ))}
      </dl>
    </>
  );
}

const ruledColumns = [
  "@4xl:grid-cols-[7rem_minmax(12rem,2fr)]",
  "@4xl:grid-cols-[7rem_minmax(12rem,2fr)_repeat(1,minmax(min-content,1fr))]",
  "@4xl:grid-cols-[7rem_minmax(12rem,2fr)_repeat(2,minmax(min-content,1fr))]",
  "@4xl:grid-cols-[7rem_minmax(12rem,2fr)_repeat(3,minmax(min-content,1fr))]",
  "@4xl:grid-cols-[7rem_minmax(12rem,2fr)_repeat(4,minmax(min-content,1fr))]",
  "@4xl:grid-cols-[7rem_minmax(12rem,2fr)_repeat(5,minmax(min-content,1fr))]",
];

export function RuledLotes({ concurso, chips = false }: UnitProps & { readonly chips?: boolean }) {
  const groups = loteGroupsOf(concurso);
  const { different } = splitFieldsOf(concurso);

  const row =
    "grid-cols-[7rem_minmax(0,1fr)] border-b border-line @4xl:col-span-full @4xl:grid-cols-subgrid";

  const cell = "wrap-break-word @4xl:border-l @4xl:border-line @4xl:px-3 @4xl:py-2.5";

  if (concurso.lotes.length === 1) return null;

  if (groups.length === 1)
    return (
      <>
        <SheetHeading>{concurso.lotes.length} lotes sem diferenças</SheetHeading>
        {chips ? (
          <div className="grid grid-cols-[7rem_minmax(0,1fr)] border-b border-line text-sm">
            <div className="border-r border-line bg-panel2 px-2 py-2.5">
              <LoteLabel numbers={groups[0].numbers} />
            </div>
            <p className="m-0 py-2.5 pl-4">Os dados do anúncio não distinguem os lotes.</p>
          </div>
        ) : (
          <p className="m-0 mt-3 text-sm">
            {groups[0].name}: os dados do anúncio não os distinguem.
          </p>
        )}
      </>
    );

  return (
    <>
      <SheetHeading>O que muda nos {concurso.lotes.length} lotes</SheetHeading>
      <div
        role="table"
        aria-label="Diferenças entre lotes"
        className={`text-sm @4xl:grid ${ruledColumns[different.length]}`}
      >
        <div role="row" className={`hidden text-xs text-muted @4xl:grid ${row}`}>
          <span role="columnheader" className={`py-2 ${chips ? "bg-panel2 px-2" : ""}`}>
            Lote
          </span>
          {["Obra", ...different.map((field) => field.label)].map((name) => (
            <span key={name} role="columnheader" className="border-l border-line px-3 py-2">
              {name}
            </span>
          ))}
        </div>
        {groups.map((group) => (
          <div key={group.name} role="row" className={`grid ${row}`}>
            <span
              role="rowheader"
              className={`py-2.5 text-muted ${chips ? "bg-panel2 px-2" : "pr-3"}`}
            >
              {chips ? <LoteLabel numbers={group.numbers} /> : group.name}
            </span>
            <div
              role="presentation"
              className="grid min-w-0 gap-y-1 border-l border-line py-2.5 pl-4 @4xl:contents"
            >
              <span role="cell" className={`font-semibold ${cell}`}>
                {group.description ?? "Sem descrição própria"}
                <Warnings lote={group.lote} />
              </span>
              {different.map((field) => (
                <span
                  key={field.label}
                  role="cell"
                  className={`${field.label === "Valor" ? "whitespace-nowrap" : ""} ${cell}`}
                >
                  <span className="text-muted @4xl:hidden">{field.label}: </span>
                  {field.read(group.lote) ?? notStated}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function RuledAnuncios({ concurso }: UnitProps) {
  return (
    <>
      <SheetHeading>Anúncios</SheetHeading>
      <dl className="m-0 text-sm">
        {concurso.anuncios.map((anuncio) => (
          <RuledRow key={anuncio.numero} label={`${anuncio.tipo}, ${anuncio.data}`}>
            <AnuncioReason anuncio={anuncio} />
            <AnuncioLink anuncio={anuncio} />
          </RuledRow>
        ))}
      </dl>
    </>
  );
}

export function RuledDifferences({ concurso }: UnitProps) {
  return (
    <>
      <Title concurso={concurso} />
      <RuledFacts concurso={concurso} />
      <RuledLotes concurso={concurso} />
      <RuledAnuncios concurso={concurso} />
    </>
  );
}

export function RuledChipDifferences({ concurso }: UnitProps) {
  return (
    <>
      <Title concurso={concurso} />
      <RuledFacts concurso={concurso} />
      <RuledLotes concurso={concurso} chips />
      <RuledAnuncios concurso={concurso} />
    </>
  );
}

function ColumnHeading({ children }: { children: ReactNode }) {
  return <h3 className="m-0 pb-2 text-base font-semibold">{children}</h3>;
}

function ColumnFacts({
  facts,
}: {
  facts: readonly { readonly label: string; readonly value: ReactNode }[];
}) {
  return (
    <dl className="m-0">
      {facts.map((fact) => (
        <div
          key={fact.label}
          className="grid gap-x-4 border-t border-line py-2.5 @min-[24rem]:grid-cols-[9rem_minmax(0,1fr)]"
        >
          <dt className="text-muted">{fact.label}</dt>
          <dd className="m-0 min-w-0 font-medium wrap-anywhere">{fact.value ?? notStated}</dd>
        </div>
      ))}
    </dl>
  );
}

function ColumnLotes({ concurso }: UnitProps) {
  const { different } = splitFieldsOf(concurso);

  return (
    <ol className="m-0 list-none p-0">
      {loteGroupsOf(concurso).map((group) => (
        <li key={group.name} className="border-t border-line py-3">
          <p className="m-0 text-muted">{group.name}</p>
          <p className="m-0 font-semibold wrap-anywhere">
            {group.description ?? "Sem descrição própria"}
          </p>
          <Warnings lote={group.lote} />
          <dl className="m-0 mt-1.5 grid gap-y-0.5">
            {different.map((field) => (
              <div key={field.label} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3">
                <dt className="text-muted">{field.label}</dt>
                <dd className="m-0 min-w-0 wrap-anywhere">{field.read(group.lote) ?? notStated}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ol>
  );
}

export function RuledTwoColumns({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;
  const distinct = loteGroupsOf(concurso).length > 1;
  const common = commonFactsOf(concurso);

  return (
    <>
      <Title concurso={concurso} />
      <div className="mt-6 grid grid-cols-1 gap-y-8 border-t-2 border-fg text-sm @min-[30rem]:grid-cols-2 @min-[30rem]:grid-rows-[auto_1fr]">
        <section className="@container min-w-0 pt-4 @min-[30rem]:pr-5">
          <ColumnHeading>O concurso</ColumnHeading>
          <ColumnFacts facts={[...noticeFactsOf(concurso), ...(distinct ? common : [])]} />
        </section>
        <section className="@container min-w-0 pt-4 @max-[30rem]:border-t-2 @max-[30rem]:border-fg @min-[30rem]:row-span-2 @min-[30rem]:border-l-2 @min-[30rem]:border-muted @min-[30rem]:pl-5">
          <ColumnHeading>{several ? `Os ${concurso.lotes.length} lotes` : "A obra"}</ColumnHeading>
          {several && !distinct ? (
            <p className="m-0 border-t border-line py-2.5">
              Os dados do anúncio não distinguem os lotes. Cada um tem:
            </p>
          ) : null}
          {distinct ? <ColumnLotes concurso={concurso} /> : <ColumnFacts facts={common} />}
        </section>
        <section className="min-w-0 @max-[30rem]:border-t-2 @max-[30rem]:border-fg @max-[30rem]:pt-4 @min-[30rem]:pr-5">
          <ColumnHeading>Anúncios</ColumnHeading>
          {concurso.anuncios.map((anuncio) => (
            <div key={anuncio.numero} className="border-t border-line py-2.5">
              <p className="m-0 text-muted">
                {anuncio.tipo}, {anuncio.data}
              </p>
              <AnuncioReason anuncio={anuncio} />
              <AnuncioLink anuncio={anuncio} />
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
