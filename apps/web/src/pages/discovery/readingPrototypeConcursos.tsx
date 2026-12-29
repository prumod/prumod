import { getRouteApi } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LoteNumbers } from "./readingPrototypeChips.js";
import {
  AllFirstTabbedConcurso,
  AnchorNavConcurso,
  CardSearchConcurso,
  CleanTabbedConcurso,
  SortableTableAlertConcurso,
} from "./readingPrototypeConcursoComponents.js";
import {
  CollapsibleSectionsConcurso,
  KpiHeaderConcurso,
  LotesAsRowsConcurso,
  LotesFirstConcurso,
  SingleColumnConcurso,
  ConcursoAndLotes,
  ShortHeadingsConcurso,
  SidebarTimelineConcurso,
  TabbedConcurso,
} from "./readingPrototypeConcursoExplore.js";
import {
  ConcursoLayer1,
  ConcursoLayer2,
  ConcursoLayer3,
  ConcursoLayer4,
  ConcursoLayer5,
  ConcursoLayer6,
} from "./readingPrototypeLayers.js";
import {
  AdaptiveTimeline,
  Combined,
  CombinedFullTable,
  PlainComparison,
  comparedFieldsOf,
} from "./readingPrototypeCompared.js";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import {
  amountOf,
  deadlineOf,
  descriptionOf,
  durationOf,
  factOf,
  groupName,
  longDate,
  loteGroupsOf,
  shortDate,
  stated,
} from "./readingPrototypeShapes.js";
import type { Lote, LoteGroup } from "./readingPrototypeShapes.js";
import {
  RuledAnuncios,
  RuledChipDifferences,
  RuledDifferences,
  RuledFacts,
  RuledRow,
  RuledTwoColumns,
} from "./readingPrototypeRuled.js";
import { ScaledTimeline, StepTimeline, VerticalTimeline } from "./readingPrototypeTimelines.js";
import {
  Anuncios,
  CommonFacts,
  Differences,
  LoteDifferences,
  Row,
  SheetHeading,
  Title,
  Warnings,
  loteFields,
  noticeFactsOf,
  notStated,
  splitFieldsOf,
} from "./readingPrototypeUnits.js";

const route = getRouteApi("/prototype/mix");

type ConcursoProps = {
  readonly concurso: PrototypeConcurso;
  readonly concursos: readonly PrototypeConcurso[];
};

type LoteField = (typeof loteFields)[number];

function TwoColumns({ concurso }: ConcursoProps) {
  if (concurso.lotes.length === 1)
    return (
      <>
        <Title concurso={concurso} />
        <div className="[&_dl]:gap-x-10 @3xl:[&_dl]:columns-2 [&_dl>div]:break-inside-avoid">
          <CommonFacts concurso={concurso} />
        </div>
        <Anuncios concurso={concurso} />
      </>
    );

  return (
    <>
      <Title concurso={concurso} />
      <div className="grid grid-cols-1 gap-x-8 @3xl:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="@container min-w-0">
          <LoteDifferences concurso={concurso} />
        </div>
        <div className="@container min-w-0">
          <CommonFacts concurso={concurso} />
        </div>
      </div>
      <Anuncios concurso={concurso} />
    </>
  );
}

const sentenceList = new Intl.ListFormat("pt-PT", { type: "conjunction" });

const phrases = [
  { label: "Valor", before: "vale ", after: "" },
  { label: "Execução", before: "tem ", after: " de execução" },
  { label: "Local", before: "fica em ", after: "" },
  { label: "Distância", before: "está a ", after: "" },
  { label: "Categoria", before: "é da categoria ", after: "" },
];

function Strong({ nowrap, children }: { nowrap?: boolean; children: ReactNode }) {
  return (
    <strong className={`font-semibold ${nowrap ? "whitespace-nowrap" : ""}`}>{children}</strong>
  );
}

function Sentence({
  subject,
  lote,
  fields,
}: {
  subject: string;
  lote: Lote;
  fields: readonly LoteField[];
}) {
  const said = fields.flatMap((field) => {
    const value = field.read(lote);
    const phrase = phrases.find((each) => each.label === field.label);

    if (!value || !phrase) return [];

    return [
      {
        ...phrase,
        value: field.label === "Local" ? value.replace(/, (.+)$/, " ($1)") : value,
      },
    ];
  });

  const silent = fields.filter((field) => !field.read(lote)).map((field) => field.label);

  const parts = sentenceList
    .formatToParts(said.map((each) => each.label))
    .map((part) => ({ part, phrase: said.find((each) => each.label === part.value) }));

  return (
    <>
      {said.length > 0 ? (
        <>
          {subject}{" "}
          {parts.map(({ part, phrase }, index) =>
            part.type === "element" && phrase ? (
              <span key={part.value}>
                {phrase.before}
                <Strong nowrap={phrase.label === "Valor"}>{phrase.value}</Strong>
                {phrase.after}
              </span>
            ) : (
              <span key={`${index} ${part.value}`}>{part.value}</span>
            ),
          )}
          .
        </>
      ) : null}
      {silent.length > 0 ? (
        <span className="text-muted">
          {" "}
          O anúncio não indica: {sentenceList.format(silent).toLocaleLowerCase("pt-PT")}.
        </span>
      ) : null}
    </>
  );
}

function Prose({ concurso }: ConcursoProps) {
  const several = concurso.lotes.length > 1;
  const groups = loteGroupsOf(concurso);
  const { common, different } = splitFieldsOf(concurso);
  const deadline = deadlineOf(concurso);
  const platform = factOf(concurso, "Plataforma");
  const value = stated(concurso.valor);
  const paragraph = "m-0 mt-4 max-w-[42rem] text-base leading-relaxed wrap-anywhere";

  return (
    <>
      <Title concurso={concurso} />
      <p className={paragraph}>
        {factOf(concurso, "Entidade adjudicante") ?? "A entidade adjudicante"}{" "}
        {deadline ? (
          <>
            recebe propostas até{" "}
            <Strong>
              {longDate(deadline)}
              {deadline.time ? `, às ${deadline.time}` : null}
            </Strong>
          </>
        ) : (
          "não indica o prazo de entrega"
        )}
        .{platform ? ` Plataforma: ${platform}.` : null} Estado:{" "}
        {factOf(concurso, "Estado")?.toLocaleLowerCase("pt-PT") ?? "não indicado"}.
      </p>
      {several ? (
        <p className={paragraph}>
          São <Strong>{concurso.lotes.length} lotes</Strong>
          {value ? (
            <>
              {" "}
              e valem <Strong>{value}</Strong> no total.{" "}
            </>
          ) : (
            ". O anúncio não indica o valor total. "
          )}
          {common.length > 0 ? (
            <Sentence subject="Cada lote" lote={concurso.lotes[0]} fields={common} />
          ) : null}
          {groups.length === 1 ? " O anúncio não os distingue." : null}
        </p>
      ) : (
        <p className={paragraph}>
          <Sentence subject="A obra" lote={concurso.lotes[0]} fields={loteFields} />
        </p>
      )}
      {several ? null : <Warnings lote={concurso.lotes[0]} />}
      {groups.length > 1 ? (
        <ol className="m-0 mt-6 list-none border-t border-line p-0">
          {groups.map((group) => (
            <li key={group.name} className="border-b border-line py-4">
              <p className="m-0 max-w-[42rem] text-base leading-relaxed wrap-anywhere">
                <span className="text-muted">{group.name}. </span>
                {group.description ? <Strong>{group.description}. </Strong> : null}
                <Sentence
                  subject={group.name.startsWith("Lotes") ? "Cada um" : "Este lote"}
                  lote={group.lote}
                  fields={different}
                />
              </p>
              <Warnings lote={group.lote} />
            </li>
          ))}
        </ol>
      ) : null}
      <Anuncios concurso={concurso} />
    </>
  );
}

function Matrix({ concurso }: ConcursoProps) {
  const groups = loteGroupsOf(concurso);
  const { common, different } = splitFieldsOf(concurso);

  const label =
    "sticky left-0 w-28 min-w-28 border-r border-line bg-panel py-2.5 pr-3 pl-0 align-top font-normal text-muted @xl:w-40 @xl:min-w-40";

  const several = concurso.lotes.length > 1;

  const merged = [
    ...noticeFactsOf(concurso),
    ...common.map((field) => ({
      label: several && field.label === "Valor" ? "Valor de cada lote" : field.label,
      value: field.read(concurso.lotes[0]),
    })),
  ];

  return (
    <>
      <Title concurso={concurso} />
      <p className="m-0 mt-6 text-sm text-muted">
        {groups.length > 1
          ? "Uma célula a toda a largura é igual em todos os lotes. Uma coluna por lote mostra o que muda."
          : several
            ? `${concurso.lotes.length} lotes sem diferenças nos dados do anúncio.`
            : null}
      </p>
      <div
        role="region"
        aria-label="Matriz de lotes"
        className="mt-3 overflow-x-auto border-t-2 border-fg"
      >
        <table className="border-separate border-spacing-0 text-sm">
          <tbody>
            {merged.map((fact) => (
              <tr key={fact.label}>
                <th scope="row" className={label}>
                  {fact.label}
                </th>
                <td colSpan={groups.length} className="py-2.5 pr-0 pl-4 align-top font-medium">
                  <div className="sticky left-32 w-fit max-w-[calc(100cqw-8rem)] @xl:left-44 @xl:max-w-[calc(100cqw-11rem)]">
                    {fact.value ?? notStated}
                    {fact.label === "Local" ? <Warnings lote={concurso.lotes[0]} /> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          {groups.length > 1 ? (
            <tbody>
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 border-r border-b-2 border-r-line border-b-fg bg-panel2 pl-2 text-muted"
                >
                  Lote
                </th>
                {groups.map((group) => (
                  <th
                    key={group.name}
                    scope="col"
                    className="w-52 min-w-52 border-r border-b-2 border-r-line border-b-fg bg-panel2 px-4 align-top last:border-r-0"
                  >
                    {group.name}
                    <span className="mt-1 block font-normal">{group.description}</span>
                    <Warnings lote={group.lote} />
                  </th>
                ))}
              </tr>
              {different.map((field) => (
                <tr key={field.label}>
                  <th scope="row" className={label}>
                    {field.label}
                  </th>
                  {groups.map((group) => (
                    <td
                      key={group.name}
                      className="border-r border-line px-4 py-2.5 align-top font-medium tabular-nums last:border-r-0"
                    >
                      {field.read(group.lote) ?? (
                        <span className="font-normal text-muted">{notStated}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ) : null}
        </table>
      </div>
      <Anuncios concurso={concurso} />
    </>
  );
}

function valuesOf(concurso: PrototypeConcurso, field: LoteField) {
  const groups = loteGroupsOf(concurso);

  return [...new Set(concurso.lotes.map(field.read))]
    .map((value) => ({
      value,
      lotes: concurso.lotes.filter((lote) => field.read(lote) === value),
      groups: groups.filter((group) => field.read(group.lote) === value),
    }))
    .toSorted((a, b) =>
      field.label === "Valor" || field.label === "Execução"
        ? (amountOf(b.value ?? "") ?? -1) - (amountOf(a.value ?? "") ?? -1)
        : b.lotes.length - a.lotes.length,
    );
}

function lotesName(lotes: readonly Lote[]) {
  return groupName(lotes.map((lote) => lote.numero));
}

function ByField({ concurso }: ConcursoProps) {
  const groups = loteGroupsOf(concurso);
  const { common, different } = splitFieldsOf(concurso);

  return (
    <>
      <Title concurso={concurso} />
      {groups.length > 1
        ? different.map((field) => {
            const values = valuesOf(concurso, field);

            return (
              <section key={field.label}>
                <SheetHeading>
                  {field.label}
                  <span className="font-normal text-muted"> · {values.length} diferentes</span>
                </SheetHeading>
                <ul className="m-0 list-none p-0 text-sm">
                  {values.map((each) => (
                    <li
                      key={each.value ?? "—"}
                      className="grid grid-cols-1 gap-x-6 border-b border-line py-2.5 @xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                    >
                      <span className="font-semibold tabular-nums wrap-anywhere">
                        {each.value ?? <span className="font-normal text-muted">{notStated}</span>}
                      </span>
                      <span className="min-w-0 wrap-anywhere">
                        {lotesName(each.lotes)}
                        {each.groups.length === 1 && each.groups[0].description ? (
                          <span className="text-muted"> · {each.groups[0].description}</span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        : null}
      <SheetHeading>
        {groups.length > 1 ? "Sem diferenças entre lotes" : "Dados do concurso"}
      </SheetHeading>
      <dl className="m-0 text-sm">
        {concurso.lotes.length > 1 && groups.length === 1 ? (
          <Row label="Lotes">{groups[0].name}: os dados do anúncio não os distinguem.</Row>
        ) : null}
        {noticeFactsOf(concurso).map((fact) => (
          <Row key={fact.label} label={fact.label}>
            {fact.value ?? notStated}
          </Row>
        ))}
        {common.map((field) => (
          <Row
            key={field.label}
            label={
              concurso.lotes.length > 1 && field.label === "Valor"
                ? "Valor de cada lote"
                : field.label
            }
          >
            {field.read(concurso.lotes[0]) ?? notStated}
            {field.label === "Local" ? <Warnings lote={concurso.lotes[0]} /> : null}
          </Row>
        ))}
      </dl>
      {groups.length > 1 ? (
        <>
          <SheetHeading>Os lotes</SheetHeading>
          <dl className="m-0 text-sm">
            {groups.map((group) => (
              <Row key={group.name} label={group.name}>
                {group.description ?? "Sem descrição própria"}
                <Warnings lote={group.lote} />
              </Row>
            ))}
          </dl>
        </>
      ) : null}
      <Anuncios concurso={concurso} />
    </>
  );
}

function FieldLines({ concurso }: ConcursoProps) {
  const several = concurso.lotes.length > 1;

  const fields = comparedFieldsOf(concurso).map((field) => ({
    ...field,
    values: valuesOf(concurso, field),
  }));

  const common = fields.filter((field) => !field.varies);

  const different = fields.filter((field) => field.varies);

  return (
    <>
      <Title concurso={concurso} />
      <SheetHeading>{several ? "Igual em todos os lotes" : "Dados do concurso"}</SheetHeading>
      <dl className="m-0 text-sm">
        {noticeFactsOf(concurso).map((fact) => (
          <RuledRow key={fact.label} label={fact.label}>
            {fact.value ?? notStated}
          </RuledRow>
        ))}
        {common.map(({ label, absent, values }) => (
          <RuledRow key={label} label={several && label === "Valor" ? "Valor de cada lote" : label}>
            {values[0].value ?? absent}
          </RuledRow>
        ))}
        {several && different.length === 0 ? (
          <RuledRow label="Lotes">
            <LoteNumbers numbers={concurso.lotes.map((lote) => lote.numero)} />
          </RuledRow>
        ) : null}
      </dl>
      {different.length > 0 ? (
        <>
          <SheetHeading>O que muda nos {concurso.lotes.length} lotes</SheetHeading>
          <dl className="m-0 text-sm">
            {different.map(({ label, absent, values }) => (
              <div
                key={label}
                className="grid grid-cols-[7rem_minmax(0,1fr)] border-b-2 border-line @xl:grid-cols-[11rem_minmax(0,1fr)]"
              >
                <dt className="border-r border-line py-2.5 pr-3 text-muted">{label}</dt>
                <dd className="m-0 min-w-0">
                  <ul className="m-0 list-none p-0">
                    {values.map(({ value, lotes }) => (
                      <li
                        key={value ?? absent}
                        className="grid border-b border-line last:border-b-0 @xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
                      >
                        <span className="py-2.5 pl-4 font-medium wrap-anywhere tabular-nums @xl:pr-3">
                          {value ?? <span className="font-normal text-muted">{absent}</span>}
                        </span>
                        <span className="bg-panel2 px-4 py-2 text-xs @xl:border-l @xl:border-line @xl:px-3 @xl:py-2.5">
                          <span className="sr-only">Lotes: </span>
                          <LoteNumbers numbers={lotes.map((lote) => lote.numero)} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      <RuledAnuncios concurso={concurso} />
    </>
  );
}

type Usual = { readonly field: LoteField; readonly value: string | undefined };

function usualOf(concurso: PrototypeConcurso) {
  const shares = loteFields.map((field) => ({
    field,
    ...valuesOf(concurso, field).toSorted((a, b) => b.lotes.length - a.lotes.length)[0],
  }));

  const isUsual = (share: (typeof shares)[number]) =>
    share.lotes.length * 2 > concurso.lotes.length;

  return {
    usual: shares.filter(isUsual),
    unusual: shares.filter((share) => !isUsual(share)).map((share) => share.field),
  };
}

function LoteExceptions({
  group,
  usual,
  unusual,
}: {
  group: LoteGroup;
  usual: readonly Usual[];
  unusual: readonly LoteField[];
}) {
  const exceptions = usual.filter(({ field, value }) => field.read(group.lote) !== value);

  return (
    <div className="min-w-0 font-normal wrap-anywhere">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <span className="font-semibold">{group.description ?? "Sem descrição própria"}</span>
        {unusual.map((field) => (
          <span key={field.label} className="font-semibold tabular-nums">
            {field.read(group.lote) ?? `${field.label} não indicado`}
          </span>
        ))}
      </div>
      <Warnings lote={group.lote} />
      {exceptions.length > 0 ? (
        <ul className="m-0 mt-1.5 list-none border-l-2 border-accent p-0 pl-3">
          {exceptions.map(({ field, value }) => (
            <li key={field.label}>
              {field.label}: <Strong>{field.read(group.lote) ?? "não indicado"}</Strong>
              <span className="text-muted">, em vez de {value ?? "não indicado"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 mt-1 text-muted">Tudo o resto como habitual.</p>
      )}
    </div>
  );
}

function UsualValue({
  concurso,
  share,
}: {
  concurso: PrototypeConcurso;
  share: Usual & { readonly lotes: readonly Lote[] };
}) {
  const { length } = concurso.lotes;

  return (
    <>
      {share.value ?? notStated}
      <span className="block text-xs font-normal text-muted">
        {share.lotes.length === length
          ? `Em todos os ${length} lotes`
          : `Em ${share.lotes.length} de ${length} lotes`}
      </span>
    </>
  );
}

function Exceptions({ concurso }: ConcursoProps) {
  const groups = loteGroupsOf(concurso);

  if (groups.length === 1) return <Differences concurso={concurso} />;

  const { usual, unusual } = usualOf(concurso);

  return (
    <>
      <Title concurso={concurso} />
      <SheetHeading>O habitual neste concurso</SheetHeading>
      <dl className="m-0 text-sm">
        {noticeFactsOf(concurso).map((fact) => (
          <Row key={fact.label} label={fact.label}>
            {fact.value ?? notStated}
          </Row>
        ))}
        {usual.map((share) => (
          <Row key={share.field.label} label={share.field.label}>
            <UsualValue concurso={concurso} share={share} />
          </Row>
        ))}
      </dl>
      <SheetHeading>Cada lote, só com o que foge ao habitual</SheetHeading>
      <ol className="m-0 list-none p-0 text-sm">
        {groups.map((group) => (
          <li
            key={group.name}
            className="grid grid-cols-1 gap-x-6 gap-y-1 border-b border-line py-3 @xl:grid-cols-[5rem_minmax(0,1fr)]"
          >
            <span className="text-muted">{group.name}</span>
            <LoteExceptions group={group} usual={usual} unusual={unusual} />
          </li>
        ))}
      </ol>
      <Anuncios concurso={concurso} />
    </>
  );
}

function OnlyDifferences({ concurso }: { concurso: PrototypeConcurso }) {
  const groups = loteGroupsOf(concurso);
  const { usual, unusual } = usualOf(concurso);

  return (
    <>
      <h4 className="m-0 mt-5 border-b border-line pb-2 text-sm font-semibold">
        {groups.length > 1 ? "O habitual" : "Igual em todos os lotes"}
      </h4>
      <dl className="m-0 text-sm">
        {usual.map((share) => (
          <RuledRow key={share.field.label} label={share.field.label}>
            <UsualValue concurso={concurso} share={share} />
          </RuledRow>
        ))}
      </dl>
      <h4 className="m-0 mt-6 border-b border-line pb-2 text-sm font-semibold">
        O que foge ao habitual
      </h4>
      {groups.length > 1 ? (
        <dl className="m-0 text-sm">
          {groups.map((group) => (
            <RuledRow key={group.name} label={group.name}>
              <LoteExceptions group={group} usual={usual} unusual={unusual} />
            </RuledRow>
          ))}
        </dl>
      ) : (
        <p className="m-0 mt-3 text-sm">
          Nada. Os dados do anúncio são iguais nos {concurso.lotes.length} lotes.
        </p>
      )}
    </>
  );
}

function EveryValue({ concurso }: { concurso: PrototypeConcurso }) {
  const { common } = splitFieldsOf(concurso);

  const label =
    "sticky left-0 w-28 min-w-28 border-r border-line bg-panel py-2.5 pr-3 pl-0 align-top font-normal text-muted @xl:w-40 @xl:min-w-40";

  const cell =
    "w-44 min-w-44 border-r border-line px-3 py-2.5 align-top tabular-nums last:border-r-0";

  return (
    <div role="region" aria-label="Comparação de lotes" className="mt-3 overflow-x-auto">
      <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 border-r border-b-2 border-r-line border-b-fg bg-panel2 py-2 pl-2 font-normal text-muted"
            >
              Campo
            </th>
            {concurso.lotes.map((lote) => (
              <th
                key={lote.numero}
                scope="col"
                className="border-r border-b-2 border-r-line border-b-fg bg-panel2 px-3 py-2 font-semibold last:border-r-0"
              >
                Lote {lote.numero}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className={label}>
              Obra
            </th>
            {concurso.lotes.map((lote) => (
              <td key={lote.numero} className={`font-semibold ${cell}`}>
                {descriptionOf(concurso.titulo, lote.obra) ?? "Sem descrição própria"}
                <Warnings lote={lote} />
              </td>
            ))}
          </tr>
          {loteFields.map((field) => (
            <tr key={field.label}>
              <th scope="row" className={label}>
                {field.label}
                {common.includes(field) ? (
                  <span className="block text-xs">igual em todos</span>
                ) : null}
              </th>
              {concurso.lotes.map((lote) => (
                <td key={lote.numero} className={cell}>
                  {field.read(lote) ?? <span className="text-muted">{notStated}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Comparison({ concurso }: ConcursoProps) {
  const { diff = false } = route.useSearch();
  const navigate = route.useNavigate();

  if (concurso.lotes.length === 1)
    return (
      <>
        <Title concurso={concurso} />
        <RuledFacts concurso={concurso} />
        <RuledAnuncios concurso={concurso} />
      </>
    );

  return (
    <>
      <Title concurso={concurso} />
      <SheetHeading>Dados do concurso</SheetHeading>
      <dl className="m-0 text-sm">
        {noticeFactsOf(concurso).map((fact) => (
          <RuledRow key={fact.label} label={fact.label}>
            {fact.value ?? notStated}
          </RuledRow>
        ))}
      </dl>
      <SheetHeading>
        <span className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          Comparar os {concurso.lotes.length} lotes
          <label className="m-0 flex cursor-pointer items-center gap-2 text-sm font-normal">
            <input
              type="checkbox"
              className="m-0 h-4 w-4 accent-accent"
              checked={diff}
              onChange={(event) =>
                void navigate({
                  search: (previous) => ({ ...previous, diff: event.target.checked || undefined }),
                  replace: true,
                  resetScroll: false,
                })
              }
            />
            Mostrar só as diferenças
          </label>
        </span>
      </SheetHeading>
      {diff ? <OnlyDifferences concurso={concurso} /> : <EveryValue concurso={concurso} />}
      <RuledAnuncios concurso={concurso} />
    </>
  );
}

type Measure = {
  readonly label: string;
  readonly read: (concurso: PrototypeConcurso) => number | undefined;
  readonly show: (concurso: PrototypeConcurso) => string | undefined;
  readonly gender: "o" | "a";
  readonly first: string;
  readonly last: string;
};

const measures: readonly Measure[] = [
  {
    label: "Valor",
    read: (concurso) => amountOf(concurso.valor),
    show: (concurso) => stated(concurso.valor),
    gender: "o",
    first: "valor mais baixo",
    last: "valor mais alto",
  },
  {
    label: "Entrega das propostas",
    read: (concurso) => deadlineOf(concurso)?.order,
    show: (concurso) => {
      const deadline = deadlineOf(concurso);

      return deadline ? shortDate(deadline) : undefined;
    },
    gender: "a",
    first: "entrega mais próxima",
    last: "entrega mais distante",
  },
  {
    label: "Execução",
    read: (concurso) => {
      const days = concurso.lotes.flatMap((lote) => amountOf(lote.prazo) ?? []);

      return days.length > 0 ? Math.max(...days) : undefined;
    },
    show: durationOf,
    gender: "a",
    first: "execução mais curta",
    last: "execução mais longa",
  },
];

function positionText(measure: Measure, below: number, above: number, total: number) {
  const { gender } = measure;

  if (total === 1) return "Sem outro concurso para comparar";

  if (below === 0) return `${gender.toUpperCase()} ${measure.first} de ${total}`;

  if (above === 0) return `${gender.toUpperCase()} ${measure.last} de ${total}`;

  const ordinal = gender === "o" ? "º" : "ª";

  return below < above
    ? `${below + 1}.${ordinal} ${measure.first} de ${total}`
    : `${above + 1}.${ordinal} ${measure.last} de ${total}`;
}

function Position({ measure, concurso, concursos }: ConcursoProps & { readonly measure: Measure }) {
  const own = measure.read(concurso);
  const known = concursos.flatMap((each) => measure.read(each) ?? []).toSorted((a, b) => a - b);

  const lowest = concursos.find((each) => measure.read(each) === known[0]);
  const highest = concursos.find((each) => measure.read(each) === known.at(-1));
  const place = own === undefined ? -1 : known.indexOf(own);

  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-1 border-b border-line py-4 @xl:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="text-muted">{measure.label}</dt>
      <dd className="m-0 min-w-0">
        <span className="text-lg leading-tight font-semibold tabular-nums">
          {measure.show(concurso) ?? notStated}
        </span>
        {own === undefined ? null : (
          <>
            <span className="block">
              {positionText(
                measure,
                known.filter((each) => each < own).length,
                known.filter((each) => each > own).length,
                known.length,
              )}
            </span>
            <span aria-hidden="true" className="mt-3 flex max-w-md items-center">
              {known.map((each, index) => (
                <span
                  key={`${index} ${each}`}
                  className="relative flex h-3 flex-1 items-center justify-center before:absolute before:inset-x-0 before:h-px before:bg-line"
                >
                  <span
                    className={`relative rounded-full ${index === place ? "h-3 w-3 bg-accent" : "h-1.5 w-1.5 bg-muted"}`}
                  />
                </span>
              ))}
            </span>
            <span className="mt-1 flex max-w-md justify-between text-xs text-muted tabular-nums">
              <span>{lowest ? measure.show(lowest) : null}</span>
              <span>{highest ? measure.show(highest) : null}</span>
            </span>
          </>
        )}
      </dd>
    </div>
  );
}

function AgainstList({ concurso, concursos }: ConcursoProps) {
  const several = concurso.lotes.length > 1;
  const { common } = splitFieldsOf(concurso);
  const measured = new Set(["Valor", "Execução"]);

  const shared = ["Plataforma", "Estado"].map((label) => {
    const value = factOf(concurso, label);

    return {
      label,
      value,
      others: concursos.filter((each) => each !== concurso && factOf(each, label) === value).length,
    };
  });

  return (
    <>
      <Title concurso={concurso} />
      <p className="m-0 mt-3 text-sm text-muted">{factOf(concurso, "Entidade adjudicante")}</p>
      <SheetHeading>Face aos {concursos.length} concursos da lista</SheetHeading>
      <dl className="m-0 text-sm">
        {measures.map((measure) => (
          <Position
            key={measure.label}
            measure={measure}
            concurso={concurso}
            concursos={concursos}
          />
        ))}
      </dl>
      <LoteDifferences concurso={concurso} />
      <SheetHeading>Outros dados</SheetHeading>
      <dl className="m-0 text-sm">
        {common
          .filter((field) => several || !measured.has(field.label))
          .map((field) => (
            <Row key={field.label} label={several ? `${field.label} de cada lote` : field.label}>
              {field.read(concurso.lotes[0]) ?? notStated}
              {field.label === "Local" ? <Warnings lote={concurso.lotes[0]} /> : null}
            </Row>
          ))}
        {shared.map((fact) => (
          <Row key={fact.label} label={fact.label}>
            {fact.value ?? notStated}
            {fact.value && fact.others > 0 ? (
              <span className="block text-xs font-normal text-muted">
                {fact.others === concursos.length - 1
                  ? "Igual em toda a lista"
                  : `Igual em mais ${fact.others} da lista`}
              </span>
            ) : null}
          </Row>
        ))}
      </dl>
      <Anuncios concurso={concurso} />
    </>
  );
}

export const concursoViews = {
  C13a: {
    name: "Separadores sem faixa de números (Tabs)",
    mark: "rest",
    View: CleanTabbedConcurso,
  },
  C13b: {
    name: "Separadores com Tudo primeiro (Tabs)",
    mark: "rest",
    View: AllFirstTabbedConcurso,
  },
  C13c: {
    name: "Navegação lateral com âncoras e secções abertas (Navigation)",
    mark: "rest",
    View: AnchorNavConcurso,
  },
  C13d: {
    name: "Cartões de lote com pesquisa e estado vazio (Card + Search)",
    mark: "rest",
    View: CardSearchConcurso,
  },
  C13e: {
    name: "Tabela ordenável com cabeçalho fixo + alerta (Table + Alert)",
    mark: "rest",
    View: SortableTableAlertConcurso,
  },
  C12a: { name: "C10a + faixa de números no topo", mark: "rest", View: KpiHeaderConcurso },
  C12b: {
    name: "Dados à esquerda, cronologia vertical à direita",
    mark: "rest",
    View: SidebarTimelineConcurso,
  },
  C12c: {
    name: "Lotes primeiro, dados administrativos em baixo",
    mark: "new",
    View: LotesFirstConcurso,
  },
  C12d: { name: "Separadores (Resumo | Lotes | Cronologia)", mark: "rest", View: TabbedConcurso },
  C12e: {
    name: "C10a com tabela de lotes por linha (sem scroll horizontal)",
    mark: "new",
    View: LotesAsRowsConcurso,
  },
  C12f: { name: "Secções recolhíveis com resumo", mark: "new", View: CollapsibleSectionsConcurso },
  C10d: {
    name: "C10c com títulos curtos: Concurso, Lotes, Obra",
    mark: "new",
    View: ShortHeadingsConcurso,
  },
  C10c: {
    name: "Cronologia, o concurso e a obra ou os lotes",
    mark: "rest",
    View: ConcursoAndLotes,
  },
  C10b: {
    name: "C10a numa só coluna, lotes por linha no fim",
    mark: "rest",
    View: SingleColumnConcurso,
  },
  C10a: {
    name: "C10 com tabela de lotes a largura total e cronologia adaptável",
    mark: "liked",
    View: CombinedFullTable,
  },
  C11a: { name: "Camada 1: só dados essenciais (1 coluna)", mark: "rest", View: ConcursoLayer1 },
  C11b: { name: "Camada 2: + o que foi alterado", mark: "rest", View: ConcursoLayer2 },
  C11c: { name: "Camada 3: + duas colunas em ecrã largo", mark: "rest", View: ConcursoLayer3 },
  C11d: { name: "Camada 4: + tabela de lotes só diferenças", mark: "rest", View: ConcursoLayer4 },
  C11e: { name: "Camada 5: + toggle Mostrar tudo", mark: "rest", View: ConcursoLayer5 },
  C11f: { name: "Camada 6: + cronologia adaptável (= C10a)", mark: "rest", View: ConcursoLayer6 },
  C8: { name: "Tabela só com o que muda", mark: "rest", View: PlainComparison },
  C9: { name: "Cronologia horizontal ou vertical", mark: "rest", View: AdaptiveTimeline },
  C1: { name: "Igual e diferente (U2)", mark: "rest", View: Differences },
  C1a: { name: "C1 com linhas entre nome e valor", mark: "rest", View: RuledDifferences },
  C2a: { name: "Duas colunas com linha ao meio", mark: "rest", View: RuledTwoColumns },
  C4: { name: "Matriz de lotes (linhas)", mark: "rest", View: Matrix },
  C7a: { name: "Cronologia vertical", mark: "rest", View: VerticalTimeline },
  C7c: { name: "Cronologia em passos", mark: "rest", View: StepTimeline },
  C10: { name: "Colunas, cronologia e tabela na direita", mark: "rest", View: Combined },
  C1b: { name: "C1a com números de lote", mark: "rest", View: RuledChipDifferences },
  C2: { name: "Duas colunas", mark: "rest", View: TwoColumns },
  C3: { name: "Em frases", mark: "rest", View: Prose },
  C4a: { name: "Campo a campo, com linhas e lotes", mark: "rest", View: FieldLines },
  C5: { name: "Por campo", mark: "rest", View: ByField },
  C6: { name: "Só as exceções", mark: "rest", View: Exceptions },
  C6a: { name: "Comparar lotes, tudo ou só diferenças", mark: "rest", View: Comparison },
  C7: { name: "Face à lista", mark: "rest", View: AgainstList },
  C7b: { name: "Cronologia à escala", mark: "rest", View: ScaledTimeline },
} as const;
