import { getRouteApi } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { RuledAnuncios, RuledRow } from "./readingPrototypeRuled.js";
import {
  daysBetween,
  deadlineOf,
  descriptionOf,
  durationOf,
  longDate,
  momentOf,
  shortDate,
  warningsOf,
} from "./readingPrototypeShapes.js";
import type { Lote, Moment } from "./readingPrototypeShapes.js";
import {
  AnuncioLink,
  SheetHeading,
  Title,
  loteFields,
  noticeFactsOf,
  notStated,
} from "./readingPrototypeUnits.js";
import type { UnitProps } from "./readingPrototypeUnits.js";

const route = getRouteApi("/prototype/mix");

type Fact = { readonly label: string; readonly value: ReactNode };

export function comparedFieldsOf(concurso: PrototypeConcurso) {
  return [
    {
      label: "Obra",
      absent: "Sem descrição própria",
      optional: true,
      read: (lote: Lote) => descriptionOf(concurso.titulo, lote.obra),
    },
    ...loteFields.map((field) => ({ ...field, absent: notStated, optional: false })),
    {
      label: "Avisos",
      absent: "Sem avisos",
      optional: true,
      read: (lote: Lote) => warningsOf(lote).join(" · ") || undefined,
    },
  ].flatMap((field) => {
    const varies = new Set(concurso.lotes.map(field.read)).size > 1;

    return varies || !field.optional || field.read(concurso.lotes[0]) ? [{ ...field, varies }] : [];
  });
}

export function sharedFactsOf(concurso: PrototypeConcurso): readonly Fact[] {
  const several = concurso.lotes.length > 1;

  return comparedFieldsOf(concurso)
    .filter((field) => !field.varies && (several || field.label !== "Obra"))
    .map((field) => ({
      label: several && field.label === "Valor" ? "Valor de cada lote" : field.label,
      value: field.read(concurso.lotes[0]) ?? field.absent,
    }));
}

export function Facts({ facts }: { facts: readonly Fact[] }) {
  return (
    <dl className="m-0 text-sm">
      {facts.map((fact) => (
        <RuledRow key={fact.label} label={fact.label}>
          {fact.value ?? notStated}
        </RuledRow>
      ))}
    </dl>
  );
}

function ShowAll() {
  const { all = false } = route.useSearch();
  const navigate = route.useNavigate();

  return (
    <label className="m-0 flex cursor-pointer items-center gap-2 text-sm font-normal">
      <input
        type="checkbox"
        role="switch"
        className="m-0 h-4 w-4 accent-accent"
        checked={all}
        onChange={(event) =>
          void navigate({
            search: (previous) => ({ ...previous, all: event.target.checked || undefined }),
            replace: true,
            resetScroll: false,
          })
        }
      />
      Mostrar tudo
    </label>
  );
}

export function LotesComparison({
  concurso,
  showToggle = true,
  children,
}: UnitProps & { readonly showToggle?: boolean; readonly children?: ReactNode }) {
  const { all = false } = route.useSearch();
  const { lotes } = concurso;
  const fields = comparedFieldsOf(concurso);
  const distinct = fields.some((field) => field.varies);
  const shown = showToggle && all ? fields : fields.filter((field) => field.varies);
  const side = "sticky left-0 border-r border-line text-left align-top font-normal text-muted";
  const cell = "border-r border-line px-3 align-top last:border-r-0";

  return (
    <>
      <SheetHeading>
        <span className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          {distinct ? `O que muda nos ${lotes.length} lotes` : `${lotes.length} lotes iguais`}
          {showToggle ? <ShowAll /> : null}
        </span>
      </SheetHeading>
      {distinct ? null : (
        <p className="m-0 max-w-none border-b border-line py-2.5 text-sm">
          Os dados do anúncio não distinguem os lotes.
        </p>
      )}
      {children}
      {shown.length > 0 ? (
        <div role="region" aria-label="Tabela de lotes" className="overflow-x-auto">
          <table
            className="table-fixed border-separate border-spacing-0 text-sm"
            style={{ minWidth: `${7 + lotes.length * 10}rem` }}
          >
            <thead>
              <tr>
                <th scope="col" className={`z-10 w-28 bg-panel2 px-2 py-2 @4xl:w-40 ${side}`}>
                  Campo
                </th>
                {lotes.map((lote) => (
                  <th
                    key={lote.numero}
                    scope="col"
                    className={`bg-panel2 py-2 font-semibold ${cell}`}
                  >
                    Lote {lote.numero}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((field) => (
                <tr key={field.label}>
                  <th scope="row" className={`bg-panel px-2 py-2.5 ${side}`}>
                    {field.label}
                    {field.varies ? null : <span className="block text-xs">igual em todos</span>}
                  </th>
                  {lotes.map((lote) => (
                    <td
                      key={lote.numero}
                      className={`py-2.5 tabular-nums ${field.label === "Obra" ? "font-semibold" : ""} ${cell}`}
                    >
                      {field.read(lote) ?? (
                        <span className="font-normal text-muted">{field.absent}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

function intervalText(from: Moment | undefined, to: Moment | undefined, end: string) {
  if (!from || !to) return undefined;

  const days = daysBetween(from, to);

  if (days < 0) return undefined;

  if (days === 0) return "No mesmo dia";

  return `${days === 1 ? "1 dia" : `${days} dias`}${end}`;
}

function stepsOf(concurso: PrototypeConcurso) {
  const deadline = deadlineOf(concurso);

  const notices = concurso.anuncios
    .map((anuncio) => ({ anuncio, moment: momentOf(anuncio.data) }))
    .toSorted((a, b) => (a.moment?.order ?? 0) - (b.moment?.order ?? 0));

  return [
    ...notices.map(({ anuncio, moment }, index) => {
      const next = notices.at(index + 1);
      const original = anuncio.tipo === "Anúncio";

      return {
        key: anuncio.numero,
        title: original ? "Publicação" : "Alteração",
        date: moment ? shortDate(moment) : anuncio.data,
        note: anuncio.motivo,
        link: <AnuncioLink anuncio={anuncio} />,
        until: next
          ? intervalText(moment, next.moment, "")
          : intervalText(moment, deadline, " até à entrega"),
        dashed: false,
        dot: original ? "border-muted bg-panel" : "border-amber bg-amber",
      };
    }),
    {
      key: "entrega",
      title: "Entrega das propostas",
      date: deadline ? shortDate(deadline) : notStated,
      note: [deadline?.weekday, deadline?.time].filter(Boolean).join(", "),
      link: null,
      until: "Início sem data",
      dashed: true,
      dot: "border-accent bg-accent",
    },
    {
      key: "execucao",
      title: "Execução",
      date: durationOf(concurso) ?? notStated,
      note: "",
      link: null,
      until: undefined,
      dashed: false,
      dot: "border-muted bg-panel",
    },
  ];
}

const timelineLayout = {
  compact: {
    list: "@2xl:auto-cols-fr @2xl:grid-flow-col",
    item: "@2xl:pr-4 @2xl:pb-0 @2xl:pl-0",
    line: "@2xl:inset-x-0 @2xl:top-[31px] @2xl:bottom-auto @2xl:border-t-2 @2xl:border-l-0",
    dot: "@2xl:top-6",
    until: "@2xl:order-first @2xl:mt-0! @2xl:h-5 @2xl:whitespace-nowrap",
    title: "@2xl:pt-7",
  },
  wide: {
    list: "@4xl:auto-cols-fr @4xl:grid-flow-col",
    item: "@4xl:pr-4 @4xl:pb-0 @4xl:pl-0",
    line: "@4xl:inset-x-0 @4xl:top-[31px] @4xl:bottom-auto @4xl:border-t-2 @4xl:border-l-0",
    dot: "@4xl:top-6",
    until: "@4xl:order-first @4xl:mt-0! @4xl:h-5 @4xl:whitespace-nowrap",
    title: "@4xl:pt-7",
  },
  vertical: {
    list: "",
    item: "",
    line: "",
    dot: "",
    until: "",
    title: "",
  },
};

function timelineLayoutOf(stepCount: number) {
  if (stepCount <= 4) return timelineLayout.compact;

  if (stepCount === 5) return timelineLayout.wide;

  return timelineLayout.vertical;
}

export function Timeline({
  concurso,
  byStepCount = false,
}: UnitProps & { readonly byStepCount?: boolean }) {
  const steps = stepsOf(concurso);
  const layout = byStepCount ? timelineLayoutOf(steps.length) : timelineLayout.compact;

  return (
    <ol aria-label="Cronologia" className={`m-0 mt-8 grid list-none p-0 text-sm ${layout.list}`}>
      {steps.map((step) => (
        <li
          key={step.key}
          className={`group relative flex min-w-0 flex-col pb-6 pl-8 last:pb-0 ${layout.item}`}
        >
          <span
            aria-hidden="true"
            className={`absolute top-3 -bottom-1 left-[7px] border-0 border-l-2 group-last:hidden ${layout.line} ${step.dashed ? "border-dashed border-muted" : "border-line"}`}
          />
          <span
            aria-hidden="true"
            className={`absolute top-0.5 left-0 h-4 w-4 rounded-full border-2 ${layout.dot} ${step.dot}`}
          />
          <span className={`order-last text-xs text-muted not-empty:mt-4 ${layout.until}`}>
            {step.until}
          </span>
          <span className={`text-muted ${layout.title}`}>{step.title}</span>
          <span className="text-base font-semibold tabular-nums">{step.date}</span>
          {step.note ? <span className="text-xs text-muted">{step.note}</span> : null}
          {step.link ? <span className="mt-1 wrap-anywhere">{step.link}</span> : null}
        </li>
      ))}
    </ol>
  );
}

export function Changes({ concurso }: UnitProps) {
  const described = concurso.anuncios.filter((anuncio) => anuncio.descricao);

  return described.length > 0 ? (
    <>
      <SheetHeading>O que foi alterado</SheetHeading>
      {described.map((anuncio) => {
        const moment = momentOf(anuncio.data);

        return (
          <div key={anuncio.numero} className="border-b border-line py-2.5 text-sm">
            <p className="m-0 text-muted">{moment ? longDate(moment) : anuncio.data}</p>
            {anuncio.motivo ? <p className="m-0 font-semibold">{anuncio.motivo}</p> : null}
            <p className="m-0 mt-1 leading-relaxed wrap-anywhere">{anuncio.descricao}</p>
          </div>
        );
      })}
    </>
  ) : null;
}

function AllFacts({ concurso }: UnitProps) {
  return (
    <>
      <SheetHeading>
        {concurso.lotes.length > 1 ? "Igual em todos os lotes" : "Dados do concurso"}
      </SheetHeading>
      <Facts facts={[...noticeFactsOf(concurso), ...sharedFactsOf(concurso)]} />
    </>
  );
}

export function PlainComparison({ concurso }: UnitProps) {
  return (
    <>
      <Title concurso={concurso} />
      <AllFacts concurso={concurso} />
      {concurso.lotes.length > 1 ? <LotesComparison concurso={concurso} /> : null}
      <RuledAnuncios concurso={concurso} />
    </>
  );
}

export function AdaptiveTimeline({ concurso }: UnitProps) {
  return (
    <>
      <Title concurso={concurso} />
      <Timeline concurso={concurso} />
      <AllFacts concurso={concurso} />
      {concurso.lotes.length > 1 ? <LotesComparison concurso={concurso} /> : null}
      <Changes concurso={concurso} />
    </>
  );
}

export function Combined({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;
  const distinct = several && comparedFieldsOf(concurso).some((field) => field.varies);
  const shared = sharedFactsOf(concurso);

  return (
    <>
      <Title concurso={concurso} />
      <Timeline concurso={concurso} />
      <div className="grid grid-cols-1 @min-[52rem]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="@container min-w-0 @min-[52rem]:pr-6">
          <SheetHeading>{distinct ? "Igual em todos os lotes" : "O concurso"}</SheetHeading>
          <Facts facts={[...noticeFactsOf(concurso), ...(distinct ? shared : [])]} />
          <Changes concurso={concurso} />
        </div>
        <div className="@container min-w-0 @min-[52rem]:border-l-2 @min-[52rem]:border-line @min-[52rem]:pl-6">
          {several ? (
            <LotesComparison concurso={concurso}>
              {distinct ? null : <Facts facts={shared} />}
            </LotesComparison>
          ) : (
            <>
              <SheetHeading>A obra</SheetHeading>
              <Facts facts={shared} />
            </>
          )}
        </div>
      </div>
    </>
  );
}

export function CombinedFullTable({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;
  const shared = sharedFactsOf(concurso);

  return (
    <>
      <Title concurso={concurso} />
      <Timeline concurso={concurso} byStepCount />
      <div className="grid grid-cols-1 @min-[52rem]:grid-cols-2">
        <div className="@container min-w-0 @min-[52rem]:pr-6">
          <SheetHeading>O concurso</SheetHeading>
          <Facts facts={noticeFactsOf(concurso)} />
          <Changes concurso={concurso} />
        </div>
        <div className="@container min-w-0 @min-[52rem]:border-l-2 @min-[52rem]:border-line @min-[52rem]:pl-6">
          <SheetHeading>{several ? "Igual em todos os lotes" : "A obra"}</SheetHeading>
          {shared.length > 0 ? (
            <Facts facts={shared} />
          ) : (
            <p className="m-0 max-w-none border-b border-line py-2.5 text-sm text-muted">
              Todos os campos variam entre os lotes.
            </p>
          )}
        </div>
      </div>
      {several ? <LotesComparison concurso={concurso} /> : null}
    </>
  );
}
