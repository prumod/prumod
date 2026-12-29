import { Fragment } from "react";
import type { ReactNode } from "react";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import {
  alterationsOf,
  amountOf,
  deadlineOf,
  durationOf,
  factOf,
  longDate,
  momentOf,
  shortDate,
  stated,
  subtitleOf,
} from "./readingPrototypeShapes.js";

export const listVariants = [
  { key: "L1", name: "Lista 1 · Tabela" },
  { key: "L2", name: "Lista 2 · Agenda de entregas" },
  { key: "L3", name: "Lista 3 · Cartões por valor" },
  { key: "L4", name: "Lista 4 · Notícias" },
] as const;

export type ListVariant = (typeof listVariants)[number]["key"];

export type Entry = { readonly index: number; readonly concurso: PrototypeConcurso };

type ListProps = {
  readonly entries: readonly Entry[];
  readonly onOpen: (index: number) => void;
};

export type TableProps = ListProps & {
  readonly selected?: readonly number[];
  readonly detail?: ReactNode;
  readonly expanded?: ReadonlySet<string>;
  readonly onExpand?: (titulos: ReadonlySet<string>) => void;
};

const card = "rounded-lg border border-line bg-panel";

export function entryAnchor(index: number) {
  return `resultado-${index}`;
}

export function lotesOf(concurso: PrototypeConcurso) {
  return concurso.lotes.length > 1 ? `${concurso.lotes.length} lotes` : undefined;
}

export function OpenButton({
  entry,
  onOpen,
  className,
}: {
  entry: Entry;
  onOpen: (index: number) => void;
  className: string;
}) {
  return (
    <button
      className={`m-0 rounded-none bg-transparent p-0 text-left font-semibold text-fg wrap-anywhere after:absolute after:inset-0 hover:text-accent ${className}`}
      onClick={() => onOpen(entry.index)}
    >
      {entry.concurso.titulo}
    </button>
  );
}

export function Subtitle({
  concurso,
  className,
}: {
  concurso: PrototypeConcurso;
  className: string;
}) {
  const subtitle = subtitleOf(concurso);

  return subtitle ? (
    <p className={`m-0 mt-1 max-w-none wrap-anywhere ${className}`}>{subtitle}</p>
  ) : null;
}

export function Changed({ concurso }: { concurso: PrototypeConcurso }) {
  return alterationsOf(concurso).length > 0 ? (
    <span className="font-semibold text-amber">Alterado</span>
  ) : null;
}

export function joined(parts: readonly (string | undefined)[]) {
  return parts.filter((part) => part !== undefined).join(" · ");
}

export function DetailRow({ columns, children }: { columns: number; children: ReactNode }) {
  return children ? (
    <tr className="@max-2xl:block">
      <td colSpan={columns} className="p-0 whitespace-normal @max-2xl:block">
        <div className="sticky left-0 w-[100cqw]">{children}</div>
      </td>
    </tr>
  ) : null;
}

export function TableList({ entries, onOpen, selected = [], detail }: TableProps) {
  const cell = "align-top @max-2xl:border-0 @max-2xl:p-0";
  const head = "sticky top-0 z-10 bg-panel2 py-2 text-xs font-semibold text-muted";

  return (
    <div className={`@container ${card}`}>
      <table className="text-sm @max-2xl:block">
        <thead className="@max-2xl:hidden">
          <tr>
            <th scope="col" className={`rounded-tl-lg pl-4 ${head}`}>
              Obra
            </th>
            <th scope="col" className={head}>
              Entrega
            </th>
            <th scope="col" className={head}>
              Concelho
            </th>
            <th scope="col" className={`text-right ${head}`}>
              Execução
            </th>
            <th scope="col" className={`rounded-tr-lg pr-4 text-right ${head}`}>
              Valor
            </th>
          </tr>
        </thead>
        <tbody className="@max-2xl:block">
          {entries.map((entry) => {
            const { concurso } = entry;
            const deadline = deadlineOf(concurso);

            return (
              <Fragment key={entry.index}>
                <tr
                  id={entryAnchor(entry.index)}
                  aria-current={selected.includes(entry.index) || undefined}
                  className={`relative ${selected.includes(entry.index) ? "bg-accent-soft" : "hover:bg-panel2"} @max-2xl:grid @max-2xl:grid-cols-2 @max-2xl:gap-x-4 @max-2xl:gap-y-1 @max-2xl:border-b @max-2xl:border-line @max-2xl:p-4`}
                >
                  <td className={`w-full pl-4 @max-2xl:col-span-2 ${cell}`}>
                    <OpenButton entry={entry} onOpen={onOpen} className="line-clamp-2" />
                    <Subtitle concurso={concurso} className="line-clamp-1" />
                    <p className="m-0 mt-1 line-clamp-1 max-w-none text-xs text-muted">
                      <Changed concurso={concurso} />
                      {alterationsOf(concurso).length > 0 ? " · " : null}
                      {joined([lotesOf(concurso), factOf(concurso, "Entidade adjudicante")])}
                    </p>
                  </td>
                  <td className={`whitespace-nowrap tabular-nums ${cell}`}>
                    {deadline ? shortDate(deadline) : "—"}
                    <span className="block text-xs text-muted">{deadline?.time}</span>
                  </td>
                  <td className={`min-w-28 @max-2xl:order-last ${cell}`}>
                    {stated(concurso.concelho) ?? "Vários locais"}
                  </td>
                  <td
                    className={`text-right whitespace-nowrap tabular-nums @max-2xl:order-last ${cell}`}
                  >
                    {durationOf(concurso) ?? "—"}
                  </td>
                  <td
                    className={`pr-4 text-right font-semibold whitespace-nowrap tabular-nums ${cell}`}
                  >
                    {stated(concurso.valor) ?? (
                      <span className="font-normal text-muted">Não indicado</span>
                    )}
                  </td>
                </tr>
                {entry.index === selected[0] ? <DetailRow columns={5}>{detail}</DetailRow> : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function monthOf({ concurso }: Entry) {
  const deadline = deadlineOf(concurso);

  return deadline ? `${deadline.month} de ${deadline.year}` : "Sem prazo de entrega";
}

function AgendaList({ entries, onOpen }: ListProps) {
  const sorted = entries.toSorted(
    (a, b) =>
      (deadlineOf(a.concurso)?.order ?? Infinity) - (deadlineOf(b.concurso)?.order ?? Infinity),
  );

  return (
    <div className="grid grid-cols-1 gap-8">
      {[...new Set(sorted.map(monthOf))].map((month) => (
        <section key={month} aria-label={month}>
          <h2 className="sticky top-0 z-10 m-0 bg-canvas py-2 text-lg font-semibold first-letter:uppercase">
            {month}
          </h2>
          <ol className="m-0 list-none border-t-2 border-fg p-0">
            {sorted
              .filter((entry) => monthOf(entry) === month)
              .map((entry) => {
                const { concurso } = entry;
                const deadline = deadlineOf(concurso);

                return (
                  <li
                    key={entry.index}
                    id={entryAnchor(entry.index)}
                    className="relative grid scroll-mt-14 grid-cols-[4.5rem_minmax(0,1fr)] gap-x-4 border-b border-line py-4 hover:bg-panel"
                  >
                    <div className="text-center">
                      <span className="block text-3xl leading-none font-semibold tabular-nums">
                        {deadline?.day ?? "—"}
                      </span>
                      <span className="mt-1.5 block text-xs text-muted">{deadline?.weekday}</span>
                      <span className="block text-xs text-muted tabular-nums">
                        {deadline?.time}
                      </span>
                    </div>
                    <div className="min-w-0 pr-3">
                      <OpenButton
                        entry={entry}
                        onOpen={onOpen}
                        className="line-clamp-3 text-base"
                      />
                      <Subtitle concurso={concurso} className="line-clamp-2 text-sm" />
                      <p className="m-0 mt-1.5 max-w-none text-sm text-muted">
                        <span className="font-semibold text-fg tabular-nums">
                          {stated(concurso.valor) ?? "Valor não indicado"}
                        </span>
                        {" · "}
                        {joined([stated(concurso.concelho) ?? "Vários locais", lotesOf(concurso)])}
                        {alterationsOf(concurso).length > 0 ? " · " : null}
                        <Changed concurso={concurso} />
                      </p>
                    </div>
                  </li>
                );
              })}
          </ol>
        </section>
      ))}
    </div>
  );
}

const bands = [
  { name: "Mais de 5 milhões de euros", from: 5_000_000, to: Infinity },
  { name: "De 1 a 5 milhões de euros", from: 1_000_000, to: 5_000_000 },
  { name: "De 500 mil a 1 milhão de euros", from: 500_000, to: 1_000_000 },
  { name: "Menos de 500 mil euros", from: 0, to: 500_000 },
  { name: "Valor total não indicado", from: -1, to: 0 },
];

function valueOf({ concurso }: Entry) {
  return amountOf(concurso.valor) ?? -1;
}

function CardList({ entries, onOpen }: ListProps) {
  const sorted = entries.toSorted((a, b) => valueOf(b) - valueOf(a));

  const filled = bands.flatMap((band) => {
    const inside = sorted.filter(
      (entry) => valueOf(entry) >= band.from && valueOf(entry) < band.to,
    );

    return inside.length > 0 ? [{ name: band.name, entries: inside }] : [];
  });

  return (
    <div className="@container grid grid-cols-1 gap-7">
      {filled.map((band) => (
        <section key={band.name} aria-label={band.name}>
          <h2 className="m-0 mb-2.5 flex items-baseline justify-between gap-4 text-sm font-semibold">
            {band.name}
            <span className="font-normal text-muted tabular-nums">{band.entries.length}</span>
          </h2>
          <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @2xl:grid-cols-2">
            {band.entries.map((entry) => {
              const { concurso } = entry;
              const deadline = deadlineOf(concurso);

              return (
                <li
                  key={entry.index}
                  id={entryAnchor(entry.index)}
                  className={`relative flex min-w-0 flex-col p-5 hover:border-accent ${card}`}
                >
                  <p className="m-0 mb-3 text-2xl leading-none font-semibold whitespace-nowrap tabular-nums">
                    {stated(concurso.valor) ?? (
                      <span className="text-base text-muted">Não indicado</span>
                    )}
                  </p>
                  <OpenButton entry={entry} onOpen={onOpen} className="line-clamp-4 text-sm" />
                  <Subtitle concurso={concurso} className="line-clamp-2 text-xs text-muted" />
                  <div className="mt-auto flex flex-wrap justify-between gap-x-4 gap-y-1 pt-4 text-xs">
                    <span className="text-muted">
                      {joined([stated(concurso.concelho) ?? "Vários locais", lotesOf(concurso)])}
                      {alterationsOf(concurso).length > 0 ? " · " : null}
                      <Changed concurso={concurso} />
                    </span>
                    <span className="font-medium tabular-nums">
                      {deadline ? `Entrega ${shortDate(deadline)}` : "Sem prazo de entrega"}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-semibold whitespace-nowrap">{children}</strong>;
}

function Story({ concurso }: { concurso: PrototypeConcurso }) {
  const deadline = deadlineOf(concurso);
  const value = stated(concurso.valor);
  const duration = durationOf(concurso);
  const council = stated(concurso.concelho);

  return (
    <p className="m-0 mt-2 max-w-none text-base leading-relaxed wrap-anywhere">
      {factOf(concurso, "Entidade adjudicante")}
      {deadline ? (
        <>
          {" "}
          recebe propostas até <Strong>{longDate(deadline)}</Strong>
          {deadline.time ? `, às ${deadline.time}` : null}.{" "}
        </>
      ) : (
        " não indica o prazo de entrega. "
      )}
      {value ? (
        <>
          O valor anunciado é de <Strong>{value}</Strong>.{" "}
        </>
      ) : (
        "O anúncio não indica o valor total. "
      )}
      {council ? `A obra é no concelho de ${council}` : "A obra é em vários locais"}
      {duration ? ` e tem ${duration} de execução.` : "."}
      {concurso.lotes.length > 1 ? ` Está dividida em ${concurso.lotes.length} lotes.` : null}
    </p>
  );
}

function StoryList({ entries, onOpen }: ListProps) {
  return (
    <ol className={`m-0 list-none px-5 py-2 sm:px-10 ${card}`}>
      {entries.map((entry) => {
        const { concurso } = entry;
        const published = momentOf(factOf(concurso, "Publicação"));

        return (
          <li
            key={entry.index}
            id={entryAnchor(entry.index)}
            className="relative border-b border-line py-7 last:border-b-0"
          >
            <div className="max-w-[44rem]">
              <p className="m-0 mb-1.5 text-xs text-muted">
                {published ? `Publicado a ${longDate(published)}` : null}
              </p>
              <OpenButton
                entry={entry}
                onOpen={onOpen}
                className={`line-clamp-4 leading-snug ${concurso.titulo.length > 150 ? "text-base" : "text-xl"}`}
              />
              <Subtitle concurso={concurso} className="line-clamp-3 text-base" />
              <Story concurso={concurso} />
              {alterationsOf(concurso).map((anuncio) => (
                <p
                  key={anuncio.numero}
                  className="m-0 mt-2 line-clamp-2 max-w-none text-sm text-amber wrap-anywhere"
                >
                  {[`Alterado: ${anuncio.motivo}`, anuncio.descricao].filter(Boolean).join(". ")}
                </p>
              ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const lists = { L1: TableList, L2: AgendaList, L3: CardList, L4: StoryList };

export function ConcursoList({
  variant,
  concursos,
  onOpen,
}: {
  variant: ListVariant;
  concursos: readonly PrototypeConcurso[];
  onOpen: (index: number) => void;
}) {
  const List = lists[variant];

  return (
    <section aria-label="Resultados">
      <p className="m-0 mb-3 text-muted">{concursos.length} concursos</p>
      <List entries={concursos.map((concurso, index) => ({ concurso, index }))} onOpen={onOpen} />
    </section>
  );
}
