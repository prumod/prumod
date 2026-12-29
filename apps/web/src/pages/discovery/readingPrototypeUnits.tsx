import type { ReactNode } from "react";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import {
  alterationsOf,
  amountOf,
  daysBetween,
  deadlineOf,
  durationOf,
  factOf,
  longDate,
  loteGroupsOf,
  momentOf,
  placeOf,
  placesOf,
  stated,
  subtitleOf,
  warningsOf,
} from "./readingPrototypeShapes.js";
import type { Lote, LoteGroup } from "./readingPrototypeShapes.js";

export const unitVariants = [
  { key: "U1", name: "Concurso 1 · Cronologia" },
  { key: "U2", name: "Concurso 2 · Igual e diferente" },
  { key: "U3", name: "Concurso 3 · Perguntas" },
  { key: "U4", name: "Concurso 4 · Painel" },
] as const;

export type UnitVariant = (typeof unitVariants)[number]["key"];

export type UnitProps = { readonly concurso: PrototypeConcurso };

type Anuncio = PrototypeConcurso["anuncios"][number];

const card = "rounded-lg border border-line bg-panel";

export const notStated = "Não indicado";

function titleSize(length: number) {
  if (length > 200) return "text-base leading-relaxed";

  return length > 90 ? "text-xl leading-snug" : "text-xl leading-tight @xl:text-2xl";
}

export function Title({ concurso }: UnitProps) {
  const subtitle = subtitleOf(concurso);

  return (
    <>
      <h2
        className={`m-0 max-w-[46rem] font-semibold wrap-anywhere ${titleSize(concurso.titulo.length)}`}
      >
        {concurso.titulo}
      </h2>
      {subtitle ? (
        <p className="m-0 mt-3 max-w-[46rem] text-base leading-relaxed wrap-anywhere">{subtitle}</p>
      ) : null}
    </>
  );
}

export function AnuncioLink({ anuncio }: { anuncio: Anuncio }) {
  return (
    <a href={anuncio.ligacao} target="_blank" rel="noopener noreferrer">
      Abrir {anuncio.tipo.toLocaleLowerCase("pt-PT")} {anuncio.numero}
    </a>
  );
}

export function AnuncioReason({ anuncio }: { anuncio: Anuncio }) {
  return (
    <>
      {anuncio.motivo ? <p className="m-0 font-semibold">{anuncio.motivo}</p> : null}
      {anuncio.descricao ? (
        <p className="m-0 mt-1 max-w-[46rem] leading-relaxed font-normal wrap-anywhere">
          {anuncio.descricao}
        </p>
      ) : null}
    </>
  );
}

export function Warnings({ lote }: { lote: Lote }) {
  return warningsOf(lote).map((aviso) => (
    <span key={aviso} className="block text-xs text-amber">
      {aviso}
    </span>
  ));
}

export function dateText(text: string | undefined) {
  const moment = momentOf(text);

  if (!moment) return notStated;

  return `${longDate(moment)}${moment.time ? `, ${moment.time}` : ""}`;
}

export function noticeFactsOf(concurso: PrototypeConcurso) {
  const several = concurso.lotes.length > 1;

  return [
    { label: "Entidade adjudicante", value: factOf(concurso, "Entidade adjudicante") },
    { label: "Entrega das propostas", value: dateText(factOf(concurso, "Prazo de entrega")) },
    { label: "Plataforma", value: factOf(concurso, "Plataforma") },
    { label: "Estado", value: factOf(concurso, "Estado") },
    ...(several ? [{ label: "Valor total", value: stated(concurso.valor) }] : []),
  ];
}

function categoriesOf(concurso: PrototypeConcurso) {
  return [...new Set(concurso.lotes.map((lote) => `${lote.categoria} (${lote.origem})`))];
}

function Step({
  when,
  title,
  strong,
  children,
}: {
  when: string;
  title: string;
  strong?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="relative border-l-2 border-line pb-9 pl-6 last:border-transparent last:pb-0">
      <span
        aria-hidden="true"
        className={`absolute top-1 -left-[9px] h-4 w-4 rounded-full border-2 ${strong ? "border-accent bg-accent" : "border-muted bg-panel"}`}
      />
      <p className="m-0 text-sm text-muted">{when}</p>
      <h3 className={`m-0 mt-0.5 mb-2 font-semibold ${strong ? "text-xl" : "text-base"}`}>
        {title}
      </h3>
      <div className="text-sm">{children}</div>
    </li>
  );
}

function ExecutionLines({ groups }: { groups: readonly LoteGroup[] }) {
  const longest = Math.max(1, ...groups.map((group) => amountOf(group.lote.prazo) ?? 0));

  return (
    <ul className="m-0 mt-4 list-none p-0">
      {groups.map((group) => {
        const days = amountOf(group.lote.prazo);

        return (
          <li key={group.name} className="border-t border-line py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <span className="min-w-0 wrap-anywhere">
                <span className="font-semibold">{group.name}</span> {group.description}
              </span>
              <span className="font-semibold whitespace-nowrap tabular-nums">
                {stated(group.lote.valor) ?? "Valor não indicado"}
              </span>
            </div>
            <p className="m-0 mt-1 max-w-none text-xs text-muted">
              {placeOf(group.lote) ?? "Local não indicado"}
            </p>
            <Warnings lote={group.lote} />
            <div className="mt-2 flex items-center gap-3 text-xs tabular-nums">
              {days && groups.length > 1 ? (
                <span className="h-1.5 flex-1">
                  <span
                    aria-hidden="true"
                    className="block h-full rounded-full bg-accent"
                    style={{ width: `${(days / longest) * 100}%` }}
                  />
                </span>
              ) : null}
              <span>{stated(group.lote.prazo) ?? "Prazo de execução não indicado"}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Chronology({ concurso }: UnitProps) {
  const deadline = deadlineOf(concurso);
  const duration = durationOf(concurso);
  const single = concurso.lotes.length === 1;

  const anuncios = concurso.anuncios.toSorted(
    (a, b) => (momentOf(a.data)?.order ?? 0) - (momentOf(b.data)?.order ?? 0),
  );

  const latest = momentOf(anuncios.at(-1)?.data);
  const wait = latest && deadline ? daysBetween(latest, deadline) : 0;

  return (
    <>
      <Title concurso={concurso} />
      <p className="m-0 mt-3 text-sm text-muted">{factOf(concurso, "Entidade adjudicante")}</p>
      <ol className="m-0 mt-8 ml-2 list-none p-0">
        {anuncios.map((anuncio) => (
          <Step
            key={anuncio.numero}
            when={dateText(anuncio.data)}
            title={anuncio.tipo === "Anúncio" ? "Anúncio publicado" : "Alteração publicada"}
          >
            <AnuncioReason anuncio={anuncio} />
            <p className="m-0 mt-1">
              <AnuncioLink anuncio={anuncio} />
            </p>
          </Step>
        ))}
        <Step
          strong
          when={wait > 0 ? `${wait} dias depois` : "Entrega"}
          title={`Entrega das propostas: ${dateText(factOf(concurso, "Prazo de entrega"))}`}
        >
          <p className="m-0">Plataforma: {factOf(concurso, "Plataforma") ?? "não indicada"}</p>
          <p className="m-0">Estado: {factOf(concurso, "Estado") ?? "não indicado"}</p>
        </Step>
        <Step
          when="Depois da adjudicação"
          title={`Execução da obra: ${duration ?? "prazo não indicado"}`}
        >
          <p className="m-0">
            {single ? "Valor anunciado" : `${concurso.lotes.length} lotes, valor total`}:{" "}
            <span className="font-semibold tabular-nums">
              {stated(concurso.valor) ?? "não indicado"}
            </span>
          </p>
          {single ? (
            <>
              <p className="m-0">Local: {placesOf(concurso)[0] ?? "não indicado"}</p>
              <Warnings lote={concurso.lotes[0]} />
            </>
          ) : null}
          <p className="m-0">Distância: {stated(concurso.distancia) ?? "não indicada"}</p>
          <p className="m-0">Categoria: {categoriesOf(concurso).join("; ")}</p>
          {single ? null : <ExecutionLines groups={loteGroupsOf(concurso)} />}
        </Step>
      </ol>
    </>
  );
}

export const loteFields: readonly { label: string; read: (lote: Lote) => string | undefined }[] = [
  { label: "Valor", read: (lote) => stated(lote.valor) },
  { label: "Execução", read: (lote) => stated(lote.prazo) },
  { label: "Local", read: placeOf },
  { label: "Distância", read: (lote) => stated(lote.distancia) },
  { label: "Categoria", read: (lote) => `${lote.categoria} (${lote.origem})` },
];

const differenceColumns = [
  "@2xl:grid-cols-[5rem_minmax(0,1fr)]",
  "@2xl:grid-cols-[5rem_minmax(0,2fr)_minmax(0,1fr)]",
  "@2xl:grid-cols-[5rem_minmax(0,2fr)_repeat(2,minmax(0,1fr))]",
  "@2xl:grid-cols-[5rem_minmax(0,2fr)_repeat(3,minmax(0,1fr))]",
  "@2xl:grid-cols-[5rem_minmax(0,2fr)_repeat(4,minmax(0,1fr))]",
  "@2xl:grid-cols-[5rem_minmax(0,2fr)_repeat(5,minmax(0,1fr))]",
];

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-x-6 border-b border-line py-2.5 @xl:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="text-muted">{label}</dt>
      <dd className="m-0 min-w-0 font-medium wrap-anywhere">{children}</dd>
    </div>
  );
}

export function SheetHeading({ children }: { children: ReactNode }) {
  return <h3 className="m-0 mt-8 border-b-2 border-fg pb-2 text-base font-semibold">{children}</h3>;
}

export function splitFieldsOf(concurso: PrototypeConcurso) {
  const varies = (read: (lote: Lote) => string | undefined) =>
    new Set(concurso.lotes.map(read)).size > 1;

  return {
    common: loteFields.filter((field) => !varies(field.read)),
    different: loteFields.filter((field) => varies(field.read)),
  };
}

export function CommonFacts({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;
  const { common } = splitFieldsOf(concurso);

  return (
    <>
      <SheetHeading>{several ? "Igual em todos os lotes" : "Dados do concurso"}</SheetHeading>
      <dl className="m-0 text-sm">
        <Row label="Entidade adjudicante">{factOf(concurso, "Entidade adjudicante")}</Row>
        <Row label="Entrega das propostas">{dateText(factOf(concurso, "Prazo de entrega"))}</Row>
        <Row label="Plataforma">{factOf(concurso, "Plataforma") ?? notStated}</Row>
        <Row label="Estado">{factOf(concurso, "Estado") ?? notStated}</Row>
        {several ? <Row label="Valor total">{stated(concurso.valor) ?? notStated}</Row> : null}
        {common.map((field) => (
          <Row
            key={field.label}
            label={several && field.label === "Valor" ? "Valor de cada lote" : field.label}
          >
            {field.read(concurso.lotes[0]) ?? notStated}
            {field.label === "Local" ? <Warnings lote={concurso.lotes[0]} /> : null}
          </Row>
        ))}
      </dl>
    </>
  );
}

export function LoteDifferences({ concurso }: UnitProps) {
  const groups = loteGroupsOf(concurso);
  const several = concurso.lotes.length > 1;
  const { different } = splitFieldsOf(concurso);
  const columns = differenceColumns[different.length];

  return (
    <>
      {several ? (
        <SheetHeading>
          {groups.length > 1
            ? `O que muda nos ${concurso.lotes.length} lotes`
            : `${concurso.lotes.length} lotes sem diferenças`}
        </SheetHeading>
      ) : null}
      {several && groups.length === 1 ? (
        <p className="m-0 mt-3 text-sm">{groups[0].name}: os dados do anúncio não os distinguem.</p>
      ) : null}
      {groups.length > 1 ? (
        <div role="table" aria-label="Diferenças entre lotes" className="text-sm">
          <div
            role="row"
            className={`hidden gap-x-4 border-b border-line py-2 text-xs text-muted @2xl:grid ${columns}`}
          >
            <span role="columnheader">Lote</span>
            <span role="columnheader">Obra</span>
            {different.map((field) => (
              <span key={field.label} role="columnheader">
                {field.label}
              </span>
            ))}
          </div>
          {groups.map((group) => (
            <div
              key={group.name}
              role="row"
              className={`grid grid-cols-1 gap-x-4 gap-y-1 border-b border-line py-3 ${columns}`}
            >
              <span role="cell" className="text-muted">
                {group.name}
              </span>
              <span role="cell" className="min-w-0 font-semibold wrap-anywhere">
                {group.description ?? "Sem descrição própria"}
                <Warnings lote={group.lote} />
              </span>
              {different.map((field) => (
                <span key={field.label} role="cell" className="min-w-0 wrap-anywhere">
                  <span className="text-muted @2xl:hidden">{field.label}: </span>
                  {field.read(group.lote) ?? notStated}
                </span>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

export function Anuncios({ concurso }: UnitProps) {
  return (
    <>
      <SheetHeading>Anúncios</SheetHeading>
      <dl className="m-0 text-sm">
        {concurso.anuncios.map((anuncio) => (
          <Row key={anuncio.numero} label={`${anuncio.tipo}, ${anuncio.data}`}>
            <AnuncioReason anuncio={anuncio} />
            <AnuncioLink anuncio={anuncio} />
          </Row>
        ))}
      </dl>
    </>
  );
}

export function Differences({ concurso }: UnitProps) {
  return (
    <>
      <Title concurso={concurso} />
      <CommonFacts concurso={concurso} />
      <LoteDifferences concurso={concurso} />
      <Anuncios concurso={concurso} />
    </>
  );
}

function Answer({
  question,
  answer,
  children,
}: {
  question: string;
  answer: string;
  children?: ReactNode;
}) {
  return (
    <section className="grid grid-cols-1 gap-x-8 gap-y-1 border-t border-line py-5 @2xl:grid-cols-[13rem_minmax(0,1fr)]">
      <h3 className="m-0 text-sm leading-7 font-normal text-muted">{question}</h3>
      <div className="min-w-0 text-sm wrap-anywhere">
        <p className="m-0 max-w-none text-lg leading-7 font-semibold">{answer}</p>
        {children}
      </div>
    </section>
  );
}

function Questions({ concurso }: UnitProps) {
  const places = placesOf(concurso);
  const platform = factOf(concurso, "Plataforma");
  const several = concurso.lotes.length > 1;

  return (
    <>
      <div className="mb-7">
        <Title concurso={concurso} />
      </div>
      <Answer
        question="Até quando posso concorrer?"
        answer={dateText(factOf(concurso, "Prazo de entrega"))}
      >
        <p className="m-0">
          {platform ? `Na plataforma ${platform}.` : "O anúncio não indica a plataforma."} Estado:{" "}
          {factOf(concurso, "Estado") ?? "não indicado"}.
        </p>
      </Answer>
      {alterationsOf(concurso).map((anuncio) => (
        <Answer
          key={anuncio.numero}
          question="O que mudou?"
          answer={anuncio.motivo || "O anúncio não indica o motivo"}
        >
          <p className="m-0 max-w-[46rem] leading-relaxed">{anuncio.descricao}</p>
          <p className="m-0 mt-1 text-muted">Alteração publicada a {dateText(anuncio.data)}.</p>
        </Answer>
      ))}
      <Answer
        question="Quanto vale?"
        answer={stated(concurso.valor) ?? "O anúncio não indica o valor total"}
      />
      <Answer
        question="Onde é a obra?"
        answer={
          places.length > 1
            ? `${places.length} locais`
            : (places[0] ?? "O anúncio não indica um só local")
        }
      >
        {places.length > 1 ? (
          <ul className="m-0 list-none p-0">
            {places.map((place) => (
              <li key={place}>{place}</li>
            ))}
          </ul>
        ) : null}
        {stated(concurso.distancia) ? (
          <p className="m-0 text-muted">A {concurso.distancia}</p>
        ) : null}
      </Answer>
      <Answer
        question="Quanto tempo dura?"
        answer={durationOf(concurso) ?? "O anúncio não indica o prazo de execução"}
      />
      {several ? (
        <Answer question="Que lotes tem?" answer={`${concurso.lotes.length} lotes`}>
          <ul className="m-0 mt-2 list-none p-0">
            {loteGroupsOf(concurso).map((group) => (
              <li key={group.name} className="border-t border-line py-2.5">
                <span className="font-semibold">{group.name}</span> {group.description}
                <span className="block text-muted">
                  {stated(group.lote.valor) ?? "Valor não indicado"}
                  {" · "}
                  {stated(group.lote.prazo) ?? "Prazo não indicado"}
                </span>
                <Warnings lote={group.lote} />
              </li>
            ))}
          </ul>
        </Answer>
      ) : null}
      <Answer
        question="Quem contrata?"
        answer={factOf(concurso, "Entidade adjudicante") ?? notStated}
      />
      <Answer question="Que tipo de obra é?" answer={categoriesOf(concurso).join("; ")} />
      <Answer
        question="Onde leio o anúncio?"
        answer={`Publicado a ${dateText(factOf(concurso, "Publicação"))}`}
      >
        {concurso.anuncios.map((anuncio) => (
          <p key={anuncio.numero} className="m-0">
            <AnuncioLink anuncio={anuncio} />
          </p>
        ))}
      </Answer>
    </>
  );
}

function Tile({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <section className={`min-w-0 p-5 wrap-anywhere ${card} ${className}`}>
      <h3 className="m-0 mb-2 text-xs font-medium text-muted">{label}</h3>
      {children}
    </section>
  );
}

function Figure({ value, note }: { value: string | undefined; note: string | undefined }) {
  return (
    <>
      <p
        className={`m-0 leading-tight font-semibold tabular-nums ${value ? "text-3xl" : "text-lg text-muted"}`}
      >
        {value ?? notStated}
      </p>
      {note ? <p className="m-0 mt-1 text-sm">{note}</p> : null}
    </>
  );
}

function LoteTile({ group }: { group: LoteGroup }) {
  return (
    <li className={`flex min-w-0 flex-col p-4 text-sm wrap-anywhere ${card}`}>
      <span className="text-xs text-muted">{group.name}</span>
      <span className="mt-1 font-semibold">{group.description ?? "Sem descrição própria"}</span>
      <Warnings lote={group.lote} />
      <span className="mt-1 text-xs text-muted">{placeOf(group.lote)}</span>
      <span className="mt-auto flex flex-wrap justify-between gap-x-4 pt-3 tabular-nums">
        <span className="font-semibold">{stated(group.lote.valor) ?? "Valor não indicado"}</span>
        <span>{stated(group.lote.prazo) ?? "Prazo não indicado"}</span>
      </span>
    </li>
  );
}

function Panel({ concurso }: UnitProps) {
  const deadline = deadlineOf(concurso);
  const places = placesOf(concurso);
  const several = concurso.lotes.length > 1;

  return (
    <div className="grid grid-cols-1 gap-3 @xl:grid-cols-6">
      <div className={`min-w-0 p-6 @xl:col-span-6 ${card}`}>
        <Title concurso={concurso} />
        <p className="m-0 mt-3 text-sm text-muted">{factOf(concurso, "Entidade adjudicante")}</p>
      </div>
      {alterationsOf(concurso).map((anuncio) => (
        <section
          key={anuncio.numero}
          className="min-w-0 rounded-lg bg-amber-soft p-5 text-sm @xl:col-span-6"
        >
          <h3 className="m-0 mb-2 text-xs font-medium text-amber">
            Alterado a {dateText(anuncio.data)}
          </h3>
          <AnuncioReason anuncio={anuncio} />
        </section>
      ))}
      <Tile label="Entrega das propostas" className="@xl:col-span-3">
        <Figure
          value={deadline ? `${deadline.day} ${deadline.month}` : undefined}
          note={
            deadline
              ? [deadline.year, deadline.weekday, deadline.time].filter(Boolean).join(", ")
              : undefined
          }
        />
      </Tile>
      <Tile label={several ? "Valor total" : "Valor anunciado"} className="@xl:col-span-3">
        <Figure
          value={stated(concurso.valor)}
          note={several ? `${concurso.lotes.length} lotes` : undefined}
        />
      </Tile>
      <Tile label="Execução" className="@xl:col-span-2">
        <p className="m-0 text-lg font-semibold">{durationOf(concurso) ?? notStated}</p>
      </Tile>
      <Tile label="Local" className="@xl:col-span-4">
        <p className="m-0 max-w-none text-lg font-semibold">
          {places.length > 1
            ? `${places.length} locais em ${concurso.concelho}`
            : (places[0] ?? notStated)}
        </p>
        {stated(concurso.distancia) ? (
          <p className="m-0 mt-1 text-sm">{concurso.distancia}</p>
        ) : null}
        {several ? null : <Warnings lote={concurso.lotes[0]} />}
      </Tile>
      {several ? (
        <section aria-label="Lotes" className="min-w-0 @xl:col-span-6">
          <h3 className="m-0 mt-3 mb-2 text-sm font-semibold">Lotes</h3>
          <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @xl:grid-cols-2">
            {loteGroupsOf(concurso).map((group) => (
              <LoteTile key={group.name} group={group} />
            ))}
          </ul>
        </section>
      ) : null}
      <Tile label="Categoria" className="text-sm @xl:col-span-3">
        {categoriesOf(concurso).map((category) => (
          <p key={category} className="m-0">
            {category}
          </p>
        ))}
      </Tile>
      <Tile label="Anúncio e plataforma" className="text-sm @xl:col-span-3">
        {concurso.anuncios.map((anuncio) => (
          <p key={anuncio.numero} className="m-0">
            <AnuncioLink anuncio={anuncio} />, {anuncio.data}
          </p>
        ))}
        <p className="m-0 mt-1">Plataforma: {factOf(concurso, "Plataforma") ?? "não indicada"}</p>
        <p className="m-0 mt-1">Estado: {factOf(concurso, "Estado") ?? "não indicado"}</p>
      </Tile>
    </div>
  );
}

const units = { U1: Chronology, U2: Differences, U3: Questions, U4: Panel };

export function ConcursoUnit({
  variant,
  concurso,
  onClose,
}: {
  variant: UnitVariant;
  concurso: PrototypeConcurso;
  onClose: () => void;
}) {
  const Unit = units[variant];

  return (
    <article id="concurso" aria-label="Concurso" className="min-w-0 scroll-mt-4">
      <button
        className="m-0 mb-3 bg-transparent p-0 text-sm text-accent hover:underline"
        onClick={onClose}
      >
        ← Voltar à lista
      </button>
      <div className={`@container ${variant === "U4" ? "" : `p-5 sm:p-8 ${card}`}`}>
        <Unit concurso={concurso} />
      </div>
    </article>
  );
}
