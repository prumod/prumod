import type { ReactNode } from "react";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { RuledAnuncios, RuledFacts, RuledLotes } from "./readingPrototypeRuled.js";
import {
  amountOf,
  daysBetween,
  deadlineOf,
  durationOf,
  groupName,
  longDate,
  momentOf,
  shortDate,
  stated,
} from "./readingPrototypeShapes.js";
import {
  AnuncioLink,
  AnuncioReason,
  SheetHeading,
  Title,
  notStated,
} from "./readingPrototypeUnits.js";
import type { UnitProps } from "./readingPrototypeUnits.js";

const undated = "O anúncio não indica quando a obra começa.";

function noticesOf(concurso: PrototypeConcurso) {
  return concurso.anuncios
    .flatMap((anuncio) => {
      const moment = momentOf(anuncio.data);
      const original = anuncio.tipo === "Anúncio";

      return moment
        ? [
            {
              anuncio,
              moment,
              title: original ? "Publicação" : "Alteração",
              since: original ? "desde a publicação" : "desde a alteração",
            },
          ]
        : [];
    })
    .toSorted((a, b) => a.moment.order - b.moment.order);
}

function daysText(days: number) {
  return days === 1 ? "1 dia" : `${days} dias`;
}

function executionsOf(concurso: PrototypeConcurso) {
  return [...new Set(concurso.lotes.map((lote) => stated(lote.prazo)))]
    .map((text) => ({
      text,
      days: amountOf(text ?? ""),
      lotes: groupName(
        concurso.lotes.filter((lote) => stated(lote.prazo) === text).map((lote) => lote.numero),
      ),
    }))
    .toSorted((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity));
}

function ExecutionBars({ concurso }: UnitProps) {
  const executions = executionsOf(concurso);
  const longest = Math.max(1, ...executions.map((each) => each.days ?? 0));

  return (
    <ul className="m-0 list-none p-0 text-sm">
      {executions.map((each) => (
        <li key={each.text ?? "—"} className="py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span className="min-w-0 wrap-anywhere">
              {concurso.lotes.length > 1 ? each.lotes : "A obra"}
            </span>
            <span className="font-semibold tabular-nums">{each.text ?? notStated}</span>
          </div>
          <div aria-hidden="true" className="mt-1.5 h-2.5">
            {each.days === undefined ? (
              <div className="h-full rounded-sm border border-dashed border-muted" />
            ) : (
              <div
                className="h-full rounded-sm bg-accent"
                style={{ width: `${(each.days / longest) * 100}%` }}
              />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Stage({
  date,
  note,
  title,
  strong,
  last,
  children,
}: {
  date: string;
  note?: string;
  title: string;
  strong?: boolean;
  last?: boolean;
  children?: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-4 @xl:grid-cols-[7rem_1rem_minmax(0,1fr)]">
      <p className="m-0 text-sm tabular-nums @max-xl:col-start-2 @xl:text-right">
        <span className="font-semibold">{date}</span>
        {note ? <span className="text-muted @xl:block"> {note}</span> : null}
      </p>
      <span
        aria-hidden="true"
        className={`relative flex justify-center @max-xl:col-start-1 @max-xl:row-span-2 @max-xl:row-start-1 ${last ? "" : "before:absolute before:inset-y-0 before:w-0.5 before:bg-line"}`}
      >
        <span
          className={`relative mt-0.5 h-4 w-4 rounded-full border-2 ${strong ? "border-accent bg-accent" : "border-muted bg-panel"}`}
        />
      </span>
      <div className="min-w-0 pb-2 text-sm">
        <h3 className="m-0 text-base leading-5 font-semibold">{title}</h3>
        {children}
      </div>
    </li>
  );
}

function Interval({ days, children }: { days?: number; children: ReactNode }) {
  return (
    <li
      className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-4 text-sm text-muted @xl:grid-cols-[7rem_1rem_minmax(0,1fr)]"
      style={{ minHeight: `${Math.min(9, 2.5 + (days ?? 0) / 12)}rem` }}
    >
      <span
        aria-hidden="true"
        className={`justify-self-center border-l-2 @xl:col-start-2 ${days === undefined ? "border-dashed border-muted" : "border-line"}`}
      />
      <span className="self-center py-2">{children}</span>
    </li>
  );
}

export function VerticalTimeline({ concurso }: UnitProps) {
  const notices = noticesOf(concurso);
  const deadline = deadlineOf(concurso);
  const latest = notices.at(-1);

  return (
    <>
      <Title concurso={concurso} />
      <ol aria-label="Cronologia" className="m-0 mt-8 list-none p-0">
        {notices.map(({ anuncio, moment, title }, index) => {
          const days = index > 0 ? daysBetween(notices[index - 1].moment, moment) : undefined;

          return [
            days === undefined ? null : (
              <Interval key={`até ${anuncio.numero}`} days={days}>
                {daysText(days)}
              </Interval>
            ),
            <Stage
              key={anuncio.numero}
              date={shortDate(moment)}
              note={moment.weekday}
              title={title}
            >
              <AnuncioReason anuncio={anuncio} />
              <AnuncioLink anuncio={anuncio} />
            </Stage>,
          ];
        })}
        {latest && deadline ? (
          <Interval days={daysBetween(latest.moment, deadline)}>
            {daysText(daysBetween(latest.moment, deadline))} até à entrega
          </Interval>
        ) : null}
        <Stage
          strong
          date={deadline ? shortDate(deadline) : notStated}
          note={[deadline?.weekday, deadline?.time].filter(Boolean).join(", ")}
          title="Entrega das propostas"
        />
        <Interval>{undated}</Interval>
        <Stage
          last
          date="Sem data"
          title={`Execução: ${durationOf(concurso) ?? "prazo não indicado"}`}
        >
          {executionsOf(concurso).length > 1 ? <ExecutionBars concurso={concurso} /> : null}
        </Stage>
      </ol>
      <RuledFacts concurso={concurso} />
      <RuledLotes concurso={concurso} />
    </>
  );
}

function ProposalScale({ concurso }: UnitProps) {
  const [first, ...later] = noticesOf(concurso);
  const deadline = deadlineOf(concurso);

  if (!first || !deadline) return <p className="m-0 mt-3 text-sm">Sem datas para mostrar.</p>;

  const total = Math.max(1, daysBetween(first.moment, deadline));

  const marks = later.map((notice) => {
    const days = daysBetween(first.moment, notice.moment);

    return { ...notice, days, share: Math.min(100, (days / total) * 100) };
  });

  return (
    <div className="mt-4 text-sm">
      {marks.map(({ anuncio, moment, title, days, share }) => (
        <div
          key={anuncio.numero}
          className={`border-amber pb-2 ${share > 50 ? "border-r-2 pr-2 text-right" : "border-l-2 pl-2"}`}
          style={share > 50 ? { marginRight: `${100 - share}%` } : { marginLeft: `${share}%` }}
        >
          <span className="font-semibold text-amber">{title}</span>
          <span className="block tabular-nums">{shortDate(moment)}</span>
          <span className="block text-xs text-muted">
            {daysText(days)} {first.since}
          </span>
        </div>
      ))}
      <div aria-hidden="true" className="relative h-2.5 rounded-sm bg-accent">
        {marks.map(({ anuncio, share }) => (
          <span
            key={anuncio.numero}
            className="absolute inset-y-0 w-0.5 bg-panel"
            style={{ left: `${share}%` }}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between gap-4">
        <span>
          <span className="font-semibold">{first.title}</span>
          <span className="block tabular-nums">{shortDate(first.moment)}</span>
        </span>
        <span className="text-right">
          <span className="font-semibold">Entrega das propostas</span>
          <span className="block tabular-nums">
            {[shortDate(deadline), deadline.time].filter(Boolean).join(", ")}
          </span>
        </span>
      </div>
    </div>
  );
}

export function ScaledTimeline({ concurso }: UnitProps) {
  const [first] = noticesOf(concurso);
  const deadline = deadlineOf(concurso);

  return (
    <>
      <Title concurso={concurso} />
      <SheetHeading>
        Propostas
        {first && deadline ? (
          <span className="font-normal text-muted">
            {" · "}
            {daysText(daysBetween(first.moment, deadline))} {first.since}
          </span>
        ) : null}
      </SheetHeading>
      <ProposalScale concurso={concurso} />
      <SheetHeading>
        Execução
        <span className="font-normal text-muted">
          {" · "}
          {durationOf(concurso) ?? "prazo não indicado"}
        </span>
      </SheetHeading>
      <p className="m-0 mt-3 mb-1 max-w-none text-sm text-muted">
        {undated} Esta escala é só da duração, diferente da escala das propostas.
      </p>
      <ExecutionBars concurso={concurso} />
      <RuledFacts concurso={concurso} />
      <RuledLotes concurso={concurso} />
      <RuledAnuncios concurso={concurso} />
    </>
  );
}

export function StepTimeline({ concurso }: UnitProps) {
  const deadline = deadlineOf(concurso);
  const perLote = executionsOf(concurso).length > 1;

  const steps = [
    ...noticesOf(concurso).map(({ anuncio, moment, title }) => ({
      key: anuncio.numero,
      title,
      value: longDate(moment),
      note: anuncio.motivo,
      tone: anuncio.tipo === "Anúncio" ? "border-muted bg-panel" : "border-amber bg-amber",
    })),
    {
      key: "entrega",
      title: "Entrega das propostas",
      value: deadline ? longDate(deadline) : notStated,
      note: deadline?.time,
      tone: "border-accent bg-accent",
    },
    {
      key: "execucao",
      title: "Execução",
      value: durationOf(concurso) ?? notStated,
      note: perLote ? "Muda de lote para lote" : "Início sem data",
      tone: "border-muted bg-panel",
    },
  ];

  return (
    <>
      <Title concurso={concurso} />
      <ol
        aria-label="Cronologia"
        className="m-0 mt-8 grid list-none p-0 text-sm @lg:auto-cols-fr @lg:grid-flow-col"
      >
        {steps.map((step) => (
          <li
            key={step.key}
            className="group relative min-w-0 pb-5 pl-7 @lg:pt-7 @lg:pr-3 @lg:pb-0 @lg:pl-0"
          >
            <span
              aria-hidden="true"
              className="absolute top-2 -bottom-2 left-[7px] w-0.5 bg-line group-last:hidden @lg:top-[7px] @lg:right-0 @lg:bottom-auto @lg:left-0 @lg:h-0.5 @lg:w-auto"
            />
            <span
              aria-hidden="true"
              className={`absolute top-0.5 left-0 h-4 w-4 rounded-full border-2 @lg:top-0 ${step.tone}`}
            />
            <span className="block text-muted">{step.title}</span>
            <span className="block font-semibold wrap-anywhere">{step.value}</span>
            {step.note ? <span className="block text-xs text-muted">{step.note}</span> : null}
          </li>
        ))}
      </ol>
      {perLote ? (
        <>
          <SheetHeading>Execução por lote</SheetHeading>
          <ExecutionBars concurso={concurso} />
        </>
      ) : null}
      <RuledFacts concurso={concurso} />
      <RuledLotes concurso={concurso} />
      <RuledAnuncios concurso={concurso} />
    </>
  );
}
