import { getRouteApi } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { prototypeConcursos } from "./readingPrototypeData.js";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { ContextReader } from "./readingPrototypeContext.js";
import { ReadingReader } from "./readingPrototypeReaders.js";
import type { Reader } from "./readingPrototypeReaders.js";
import { ConcursoList, entryAnchor, listVariants } from "./readingPrototypeLists.js";
import type { ListVariant } from "./readingPrototypeLists.js";
import { ConcursoUnit, unitVariants } from "./readingPrototypeUnits.js";
import type { UnitVariant } from "./readingPrototypeUnits.js";
import { worstCaseConcursos } from "./readingPrototypeWorstData.js";

const route = getRouteApi("/prototype/reading");

const Concursos = createContext(prototypeConcursos);

const datasets = [
  { key: undefined, name: "Demo data" },
  { key: "worst", name: "Worst case" },
] as const;

type Variant = "atual" | "A" | "B" | "C" | "H" | Reader | ListVariant | UnitVariant;

const pageVariants: readonly { key: Variant; name: string }[] = [
  { key: "atual", name: "Página atual" },
  { key: "A", name: "A · Lista + leitura" },
  { key: "B", name: "B · Leitor focado" },
  { key: "C", name: "C · Dossier estruturado" },
  { key: "D", name: "D · Citações" },
  { key: "G", name: "G · Leitura rápida" },
  { key: "H", name: "H · Assistente em contexto" },
];

const variantGroups: readonly {
  name: string;
  variants: readonly { key: Variant; name: string }[];
}[] = [
  { name: "Variações da lista", variants: listVariants },
  { name: "Variações do concurso", variants: unitVariants },
  { name: "Páginas anteriores", variants: pageVariants },
];

const variants = variantGroups.flatMap((group) => group.variants);

const field = "min-w-40 flex-[1_1_180px]";

const fieldLabel = "mx-0 mt-0 mb-1 flex items-baseline justify-between gap-2 text-xs font-semibold";

const input =
  "h-8 w-full rounded-[7px] border border-line bg-panel2 px-2.5 text-xs flex items-center";

const smallButton =
  "m-0 cursor-pointer rounded-[7px] border border-line bg-panel2 px-[7px] py-0.5 text-xs text-fg hover:border-accent";

const card = "rounded-lg border border-line bg-panel";

const anuncioColumns = ["Tipo", "Número", "Publicação", "Motivo", "Ligação"];

const loteColumns = [
  "Lote",
  "Obra",
  "Categoria",
  "Valor anunciado",
  "Prazo de execução",
  "Distrito",
  "Concelho",
  "Freguesia",
  "Distância",
];

const shortFields = [
  { label: "Lotes", width: 34 },
  { label: "Valor anunciado total", width: 66 },
  { label: "Distância", width: 40 },
  { label: "Distrito", width: 34 },
  { label: "Concelho", width: 90 },
  { label: "Freguesia", width: 96 },
  { label: "Local da execução", width: 170 },
];

const groups = [152, 112, 152, 152, 152, 152, 152, 152, 152, 112].map((height, index) => ({
  id: index,
  titleWidth: [203, 325, 190, 293, 317, 383, 253, 308, 283, 270][index],
  fields: [...shortFields, { label: "Categoria", width: height === 152 ? 390 : 130 }],
}));

function Bar({ width, tone = "bg-line" }: { width: number; tone?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-[0.75em] max-w-full rounded-[3px] align-baseline ${tone}`}
      style={{ width }}
    />
  );
}

function Fact({ label, width }: { label: string; width: number }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="m-0 font-semibold">
        <Bar width={width} tone="bg-muted/45" />
      </dd>
    </div>
  );
}

export function Heading() {
  return (
    <div className="mb-3 flex h-9 items-center justify-between gap-3">
      <h1 className="m-0 text-xl font-semibold">Concursos dentro do raio</h1>
      <span className="mr-2.5 h-4 w-4 rounded-full border-2 border-muted" aria-hidden="true" />
    </div>
  );
}

export function Profile() {
  return (
    <div className={`mb-4 px-4 py-3 ${card}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <dl className="m-0 grid grid-cols-1 flex-1 gap-x-8 gap-y-2 sm:grid-cols-4">
          <Fact label="Nome" width={67} />
          <Fact label="Localização" width={34} />
          <Fact label="Raio" width={39} />
          <Fact label="Alvará" width={120} />
        </dl>
        <span className="shrink-0 rounded-md border border-line bg-panel2 px-3 py-1.5 text-xs font-medium">
          Editar perfil
        </span>
      </div>
    </div>
  );
}

function Field({ label, width }: { label: string; width: number }) {
  return (
    <div className={field}>
      <div className={fieldLabel}>{label}</div>
      <div className={input}>
        <Bar width={width} />
      </div>
    </div>
  );
}

function CheckLine({ width, count }: { width: number; count?: boolean }) {
  return (
    <div className="flex h-4 items-center gap-2 text-xs">
      <span className="h-[13px] w-[13px] rounded-[2px] border border-muted" />
      <Bar width={width} />
      {count ? (
        <span className="ml-auto">
          <Bar width={42} />
        </span>
      ) : null}
    </div>
  );
}

function Filters() {
  return (
    <div
      className={`mb-4 flex flex-wrap gap-x-3.5 gap-y-2.5 p-3 ${card}`}
      role="group"
      aria-label="Filtros"
    >
      <div className="flex basis-full items-center justify-between">
        <h2 className="m-0 text-sm">Filtros</h2>
        <span className={smallButton}>Limpar filtros</span>
      </div>
      <div className={`${field} min-h-20 pt-5`}>
        <div className={fieldLabel}>
          Distância até <Bar width={38} />
        </div>
        <div className="my-2 h-1.5 rounded-full bg-accent" />
        <div className="flex justify-between text-xs">
          <Bar width={6} />
          <Bar width={78} />
        </div>
      </div>
      <div className="min-w-64 flex-[1_1_260px]">
        <div className={fieldLabel}>
          Valor anunciado <Bar width={57} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className={input}>
            <Bar width={36} />
          </div>
          <div className={input}>
            <Bar width={36} />
          </div>
        </div>
      </div>
      <Field label="Publicação de" width={76} />
      <Field label="Publicação até" width={76} />
      <Field label="Prazo de entrega de" width={76} />
      <Field label="Prazo de entrega até" width={76} />
      <div className={field}>
        <div className={fieldLabel}>Estado</div>
        <div className="grid gap-1">
          <CheckLine width={38} />
          <CheckLine width={89} />
          <CheckLine width={134} />
        </div>
      </div>
      <Field label="Ordenar por" width={102} />
      <div className="min-w-52 flex-[1_1_240px] basis-full">
        <div className={fieldLabel}>
          Entidade adjudicante <Bar width={32} />
        </div>
        <div className="grid grid-cols-1 h-40 content-start gap-0.5 overflow-hidden rounded-[7px] border border-line bg-panel2 p-1.5">
          {[130, 266, 200, 210, 212, 176, 154].map((width) => (
            <div key={width} className="px-1.5 py-0.5">
              <CheckLine width={width} count />
            </div>
          ))}
        </div>
      </div>
      <div className="basis-full">
        <div className={fieldLabel}>
          Categoria <Bar width={32} />
        </div>
        <span className="inline-flex h-8 items-center rounded-[6px] border border-line bg-panel2 px-2.5 text-xs">
          <Bar width={80} />
        </span>
      </div>
    </div>
  );
}

export function CollapsedFilters() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className={`mb-4 flex flex-wrap items-center gap-2 px-3 py-2 ${card}`}>
        <button className={smallButton} aria-expanded={open} onClick={() => setOpen(!open)}>
          Filtros {open ? "▾" : "▸"}
        </button>
        <span className={smallButton}>Locais</span>
        {[72, 96, 110].map((width) => (
          <span key={width} className="rounded-[6px] bg-accent-soft px-2.5 py-0.5 text-xs">
            <Bar width={width} />
          </span>
        ))}
        <span className="ml-auto text-xs text-muted">Limpar filtros</span>
      </div>
      {open ? <Filters /> : null}
    </>
  );
}

function Listing({ onOpen }: { onOpen: (index: number) => void }) {
  const concursos = useContext(Concursos);

  return (
    <>
      <div className="mb-4 flex h-[22px] items-center">
        <span className={smallButton}>Locais</span>
      </div>
      <p className="mt-0 mb-2 min-h-6">
        <Bar width={48} />
      </p>
      <div className="border border-line bg-panel2 text-sm">
        {groups.map((group) => (
          <div key={group.id} className="border-b border-line px-2 py-[0.8rem] last:border-b-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="w-5 shrink-0 text-center text-muted">▸</span>
                <Bar width={group.titleWidth} tone="bg-muted/45" />
              </span>
              <span className="flex flex-wrap items-center gap-x-4 text-xs">
                <Bar width={39} />
                <Bar width={198} />
                <button
                  className="m-0 text-popover-title"
                  onClick={() => onOpen(group.id % concursos.length)}
                >
                  Consultar
                </button>
              </span>
            </div>
            <dl className="mt-2 mb-[9px] flex flex-wrap gap-x-6 gap-y-2 text-xs">
              {group.fields.map((each) => (
                <Fact key={each.label} {...each} />
              ))}
            </dl>
          </div>
        ))}
      </div>
    </>
  );
}

type ReadingProps = {
  concurso: PrototypeConcurso;
  onClose: () => void;
};

type SteppedReadingProps = ReadingProps & {
  selected: number;
  onSelect: (index: number) => void;
};

function factOf(concurso: PrototypeConcurso, label: string) {
  return concurso.factos.find((fact) => fact.label === label)?.value ?? "—";
}

function CompactListing({
  selected,
  onSelect,
}: {
  selected: number;
  onSelect: (index: number) => void;
}) {
  const concursos = useContext(Concursos);

  return (
    <aside
      aria-label="Resultados"
      className={`overflow-y-auto xl:sticky xl:top-4 xl:max-h-[calc(100dvh-6rem)] ${card}`}
    >
      <p className="m-0 border-b border-line px-3 py-2.5 text-muted">
        {concursos.length} concursos
      </p>
      {concursos.map((concurso, index) => (
        <button
          key={concurso.titulo}
          aria-pressed={selected === index}
          className={`block w-full rounded-none border-b border-line px-3 py-3 text-left text-sm text-fg ${selected === index ? "bg-accent-soft shadow-[inset_3px_0_0_var(--color-accent)]" : "bg-panel hover:bg-panel2"}`}
          onClick={() => onSelect(index)}
        >
          <span className="block font-semibold">{concurso.titulo}</span>
          <span className="mt-1 flex justify-between gap-3 text-xs font-medium tabular-nums">
            <span>{concurso.valor}</span>
            <span>{concurso.distancia}</span>
          </span>
          <span className="mt-1 block text-xs text-muted">
            Entrega: {factOf(concurso, "Prazo de entrega")}
          </span>
        </button>
      ))}
    </aside>
  );
}

function Table({ columns, children }: { columns: readonly string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className="text-xs whitespace-nowrap text-muted">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function TextFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="m-0 font-semibold">{value}</dd>
    </div>
  );
}

function Facts({ concurso }: { concurso: PrototypeConcurso }) {
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-3">
      {concurso.factos.map((fact) => (
        <TextFact key={fact.label} {...fact} />
      ))}
    </dl>
  );
}

function Avisos({ avisos }: { avisos: readonly string[] }) {
  return avisos.map((aviso) => (
    <span key={aviso} className="block text-xs text-amber">
      ⚠ {aviso}
    </span>
  ));
}

function LoteCards({ concurso }: { concurso: PrototypeConcurso }) {
  return (
    <div className="grid grid-cols-1 gap-3">
      {concurso.lotes.map((lote) => (
        <div key={lote.numero} className="rounded-md border border-line p-4">
          <div className="mb-3 flex items-baseline justify-between gap-6 text-base font-semibold">
            <div>
              <span className="block text-xs font-normal text-muted">Lote {lote.numero}</span>
              {lote.obra}
              <Avisos avisos={lote.avisos} />
            </div>
            <span className="whitespace-nowrap tabular-nums">{lote.valor}</span>
          </div>
          <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2">
            <TextFact label="Prazo de execução" value={lote.prazo} />
            <TextFact label="Distrito" value={lote.distrito} />
            <TextFact label="Concelho" value={lote.concelho} />
            <TextFact label="Freguesia" value={lote.freguesia} />
            <TextFact label="Distância" value={lote.distancia} />
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
            <span className="text-muted">Categoria</span>
            <span>{lote.categoria}</span>
            <span className="text-muted">({lote.origem})</span>
            <span className={smallButton}>Alterar</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function AnuncioLink({ href }: { href: string }) {
  return (
    <a className="break-all" href={href} target="_blank" rel="noopener noreferrer">
      {href}
    </a>
  );
}

function AnuncioLines({ concurso }: { concurso: PrototypeConcurso }) {
  return (
    <div className="divide-y divide-line border-y border-line">
      {concurso.anuncios.map((anuncio) => (
        <div
          key={anuncio.numero}
          className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-3 text-sm"
        >
          <span className="font-semibold">{anuncio.tipo}</span>
          <span className="tabular-nums">{anuncio.numero}</span>
          <span className="tabular-nums">{anuncio.data}</span>
          <span className="empty:hidden">{anuncio.motivo}</span>
          <AnuncioLink href={anuncio.ligacao} />
          <span className="basis-full text-muted empty:hidden">{anuncio.descricao}</span>
        </div>
      ))}
    </div>
  );
}

function CurrentConsulta({ concurso, onClose }: ReadingProps) {
  return (
    <section aria-label="Consulta" className={`mb-4 p-4 ${card}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <h2 className="m-0 text-base font-semibold">{concurso.titulo}</h2>
        <button className="m-0" onClick={onClose}>
          Fechar consulta
        </button>
      </div>
      <div className="mb-4">
        <Facts concurso={concurso} />
      </div>
      <h3 className="mt-0 mb-2 text-sm font-semibold">Anúncios</h3>
      <div className="mb-4">
        <Table columns={anuncioColumns}>
          {concurso.anuncios.map((anuncio) => (
            <tr key={anuncio.numero}>
              <td className="whitespace-nowrap">{anuncio.tipo}</td>
              <td className="whitespace-nowrap tabular-nums">{anuncio.numero}</td>
              <td className="whitespace-nowrap tabular-nums">{anuncio.data}</td>
              <td>
                {anuncio.motivo}
                <span className="block text-xs text-muted empty:hidden">{anuncio.descricao}</span>
              </td>
              <td>
                <AnuncioLink href={anuncio.ligacao} />
              </td>
            </tr>
          ))}
        </Table>
      </div>
      <h3 className="mt-0 mb-2 text-sm font-semibold">Lotes dentro do raio</h3>
      <Table columns={loteColumns}>
        {concurso.lotes.map((lote) => (
          <tr key={lote.numero}>
            <td className="tabular-nums">{lote.numero}</td>
            <td className="min-w-[14rem]">
              {lote.obra}
              <Avisos avisos={lote.avisos} />
            </td>
            <td>
              <span className="flex min-w-[15rem] flex-col items-start gap-1">
                {lote.categoria}
                <span className="text-xs text-muted">{lote.origem}</span>
                <span className={smallButton}>Alterar</span>
              </span>
            </td>
            <td className="whitespace-nowrap tabular-nums">{lote.valor}</td>
            <td className="whitespace-nowrap tabular-nums">{lote.prazo}</td>
            <td className="whitespace-nowrap">{lote.distrito}</td>
            <td className="whitespace-nowrap">{lote.concelho}</td>
            <td className="min-w-[10rem]">{lote.freguesia}</td>
            <td className="whitespace-nowrap tabular-nums">{lote.distancia}</td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

function ReadingTitle({ concurso }: { concurso: PrototypeConcurso }) {
  return (
    <>
      <p className="m-0 text-xs font-semibold text-accent">
        {concurso.valor} · {concurso.distancia} · {concurso.concelho}
      </p>
      <h2 className="mt-2 mb-5 text-3xl leading-tight font-semibold">{concurso.titulo}</h2>
    </>
  );
}

function ReadingSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="mt-0 mb-3 text-lg font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function LotesAndAnuncios({ concurso }: { concurso: PrototypeConcurso }) {
  return (
    <>
      <ReadingSection title="Lotes dentro do raio">
        <LoteCards concurso={concurso} />
      </ReadingSection>
      <ReadingSection title="Anúncios">
        <AnuncioLines concurso={concurso} />
      </ReadingSection>
    </>
  );
}

function VariantA({ concurso, selected, onSelect }: Omit<SteppedReadingProps, "onClose">) {
  return (
    <>
      <CollapsedFilters />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[20rem_minmax(0,1fr)] xl:items-start">
        <CompactListing selected={selected} onSelect={onSelect} />
        <article aria-label="Leitura" className={`min-w-0 p-6 ${card}`}>
          <ReadingTitle concurso={concurso} />
          <div className="border-y border-line py-4">
            <Facts concurso={concurso} />
          </div>
          <LotesAndAnuncios concurso={concurso} />
        </article>
      </div>
    </>
  );
}

function VariantB({ concurso, selected, onSelect, onClose }: SteppedReadingProps) {
  const concursos = useContext(Concursos);
  const last = concursos.length - 1;

  return (
    <article aria-label="Leitura" className={`px-6 py-8 sm:px-12 ${card}`}>
      <div className="mb-8 flex items-center justify-between border-b border-line pb-4">
        <button className={smallButton} onClick={onClose}>
          ← Voltar à lista
        </button>
        <span className="flex gap-2">
          <button
            className={smallButton}
            disabled={selected === 0}
            onClick={() => onSelect(selected - 1)}
          >
            Anterior
          </button>
          <button
            className={smallButton}
            disabled={selected === last}
            onClick={() => onSelect(selected + 1)}
          >
            Seguinte
          </button>
        </span>
      </div>
      <div className="mx-auto max-w-[46rem]">
        <ReadingTitle concurso={concurso} />
        <div className="rounded-md bg-accent-soft p-5">
          <Facts concurso={concurso} />
        </div>
        <LotesAndAnuncios concurso={concurso} />
      </div>
    </article>
  );
}

function VariantC({ concurso, onClose }: ReadingProps) {
  const sections = [
    { id: "dados", title: "Dados do concurso", body: <Facts concurso={concurso} /> },
    { id: "lotes", title: "Lotes dentro do raio", body: <LoteCards concurso={concurso} /> },
    { id: "anuncios", title: "Anúncios", body: <AnuncioLines concurso={concurso} /> },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_13rem] xl:items-start">
      <article aria-label="Leitura" className={`min-w-0 p-6 ${card}`}>
        <ReadingTitle concurso={concurso} />
        <div className="grid grid-cols-1 gap-2">
          {sections.map((section) => (
            <details
              key={section.id}
              id={section.id}
              open
              className="rounded-md border border-line"
            >
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
                {section.title}
              </summary>
              <div className="border-t border-line p-4">{section.body}</div>
            </details>
          ))}
        </div>
      </article>
      <aside className={`p-4 xl:sticky xl:top-4 ${card}`}>
        <button className={smallButton} onClick={onClose}>
          ← Voltar à lista
        </button>
        <nav aria-label="Mapa do dossier" className="mt-4 grid gap-2 text-sm">
          {sections.map((section) => (
            <a key={section.id} href={`#${section.id}`}>
              {section.title}
            </a>
          ))}
        </nav>
      </aside>
    </div>
  );
}

export function Assistant({ onHide }: { onHide?: () => void }) {
  return (
    <section
      aria-label="Assistente"
      className={`flex min-h-[26rem] flex-col overflow-hidden lg:sticky lg:top-4 lg:max-h-[calc(100dvh-6rem)] ${card}`}
    >
      <div className="flex items-baseline justify-between gap-2 border-b border-line px-3 py-2.5">
        <h2 className="m-0 text-sm font-semibold">Assistente</h2>
        <span className="flex gap-1.5">
          <span
            className={`flex h-7 items-center rounded-[7px] border border-line text-xs whitespace-nowrap text-muted ${onHide ? "px-2" : "px-3"}`}
          >
            Nova conversa
          </span>
          {onHide ? (
            <button
              id="esconder-assistente"
              aria-label="Esconder assistente"
              title="Esconder assistente"
              className="m-0 flex h-7 items-center rounded-[7px] border border-line bg-panel px-2 py-0 text-xs font-semibold text-fg"
              onClick={onHide}
            >
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none">
                <rect
                  x="3"
                  y="4"
                  width="14"
                  height="12"
                  rx="1.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="m11 8-3 2 3 2"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          ) : null}
        </span>
      </div>
      <div className="flex flex-wrap gap-[5px] px-3 pt-2.5 pb-2">
        {[121, 151, 174, 154, 87].map((width) => (
          <span
            key={width}
            className="rounded-md border border-line bg-panel2 px-[9px] py-[3px] text-xs"
          >
            <Bar width={width} />
          </span>
        ))}
      </div>
      <p className="m-0 border-b border-line px-3 py-2 text-xs">
        <Bar width={350} /> <Bar width={60} />
      </p>
      <div className="min-h-[16rem] flex-1 p-3 text-xs">
        <Bar width={330} /> <Bar width={210} />
      </div>
      <div className="flex items-center gap-1.5 border-t border-line px-3 py-2.5">
        <div className={input}>
          <Bar width={140} />
        </div>
        <span className="flex h-8 shrink-0 items-center rounded-[7px] bg-accent px-3 text-xs font-medium text-onaccent">
          Enviar
        </span>
      </div>
    </section>
  );
}

function PrototypeSwitcher({
  current,
  onChange,
}: {
  current: Variant;
  onChange: (variant: Variant) => void;
}) {
  const index = variants.findIndex((variant) => variant.key === current);

  function cycle(step: number) {
    onChange(variants[(index + step + variants.length) % variants.length].key);
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.target instanceof HTMLElement &&
        event.target.matches("input, textarea, select, [contenteditable='true']")
      )
        return;

      if (event.key === "ArrowLeft") cycle(-1);

      if (event.key === "ArrowRight") cycle(1);
    }

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full border border-fg bg-fg px-3 py-2 text-xs text-panel shadow-lg">
      <button
        aria-label="Variante anterior"
        className="rounded-full bg-transparent px-2 text-panel hover:bg-muted"
        onClick={() => cycle(-1)}
      >
        ←
      </button>
      <select
        aria-label="Variante"
        className="w-60 max-w-[55vw] cursor-pointer border-0 bg-fg text-center font-sans text-xs font-semibold text-panel"
        value={current}
        onChange={(event) => {
          const next = variants.find((variant) => variant.key === event.target.value);

          if (next) onChange(next.key);
        }}
      >
        {variantGroups.map((group) => (
          <optgroup key={group.name} label={group.name}>
            {group.variants.map((variant) => (
              <option key={variant.key} value={variant.key}>
                {variant.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <button
        aria-label="Variante seguinte"
        className="rounded-full bg-transparent px-2 text-panel hover:bg-muted"
        onClick={() => cycle(1)}
      >
        →
      </button>
    </div>
  );
}

function DataToggle({
  current,
  onChange,
}: {
  current: "worst" | undefined;
  onChange: (data: "worst" | undefined) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Data"
      className="fixed bottom-[4.75rem] left-1/2 z-30 flex -translate-x-1/2 gap-1 rounded-full bg-line p-1 text-xs whitespace-nowrap shadow-lg"
    >
      {datasets.map((dataset) => (
        <button
          key={dataset.name}
          aria-pressed={current === dataset.key}
          className={`m-0 rounded-full px-3 py-1 text-fg ${current === dataset.key ? "bg-panel font-semibold" : "bg-transparent"}`}
          onClick={() => onChange(dataset.key)}
        >
          {dataset.name}
        </button>
      ))}
    </div>
  );
}

export function ReadingPrototypePage() {
  const { variant = "atual", data, n = 0 } = route.useSearch();
  const concursos = data === "worst" ? worstCaseConcursos : prototypeConcursos;
  const navigate = route.useNavigate();
  const [reading, setReading] = useState(true);
  const [selected, setSelected] = useState(0);
  const concurso = concursos[selected] ?? concursos[0];

  const [lastList, setLastList] = useState<ListVariant>("L1");
  const [lastUnit, setLastUnit] = useState<UnitVariant>("U1");
  const list = listVariants.find((each) => each.key === variant)?.key;
  const unit = unitVariants.find((each) => each.key === variant)?.key;

  const reader = variant === "D" || variant === "G" ? variant : undefined;

  function changeVariant(next: Variant) {
    setReading(true);

    if (list) setLastList(list);

    if (unit) setLastUnit(unit);

    void navigate({ search: { variant: next, data, n }, replace: true, resetScroll: false });
  }

  async function goTo(next: ListVariant | UnitVariant, index: number, target: string) {
    await navigate({ search: { variant: next, data, n: index }, resetScroll: false });
    requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView());
  }

  function openUnit(from: ListVariant, index: number) {
    setLastList(from);
    void goTo(lastUnit, index, "concurso");
  }

  function closeUnit(from: UnitVariant) {
    setLastUnit(from);
    void goTo(lastList, n, entryAnchor(n));
  }

  function open(index: number) {
    setSelected(index);
    setReading(true);
  }

  const close = () => setReading(false);

  function changeData(next: "worst" | undefined) {
    void navigate({ search: { variant, data: next, n }, replace: true });
  }

  const listed = variant === "atual" || (variant !== "A" && !reader && !reading);

  return (
    <Concursos value={concursos}>
      {list || unit ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
          <div className="min-w-0">
            <Heading />
            <Profile />
            <CollapsedFilters />
            {list ? (
              <ConcursoList
                variant={list}
                concursos={concursos}
                onOpen={(index) => openUnit(list, index)}
              />
            ) : null}
            {unit ? (
              <ConcursoUnit
                variant={unit}
                concurso={concursos[n] ?? concursos[0]}
                onClose={() => closeUnit(unit)}
              />
            ) : null}
          </div>
          <Assistant />
        </div>
      ) : variant === "H" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
          <ContextReader
            key={data ?? "demo"}
            concursos={concursos}
            surroundings={
              <>
                <Heading />
                <Profile />
                <CollapsedFilters />
              </>
            }
          />
        </div>
      ) : reader ? (
        <ReadingReader
          key={`${reader} ${concurso.titulo}`}
          reader={reader}
          concurso={concurso}
          listing={<CompactListing selected={selected} onSelect={setSelected} />}
          heading={
            <>
              <Heading />
              <Profile />
              <CollapsedFilters />
            </>
          }
          assistant={<Assistant />}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
          <section className="min-w-0">
            <Heading />
            <Profile />
            {variant === "atual" && reading ? (
              <CurrentConsulta concurso={concurso} onClose={close} />
            ) : null}
            {variant === "A" ? (
              <VariantA concurso={concurso} selected={selected} onSelect={setSelected} />
            ) : null}
            {variant === "B" && reading ? (
              <VariantB
                concurso={concurso}
                selected={selected}
                onSelect={setSelected}
                onClose={close}
              />
            ) : null}
            {variant === "C" && reading ? <VariantC concurso={concurso} onClose={close} /> : null}
            {listed ? (
              <>
                <Filters />
                <Listing onOpen={open} />
              </>
            ) : null}
          </section>
          <Assistant />
        </div>
      )}
      <PrototypeSwitcher current={variant} onChange={changeVariant} />
      <DataToggle current={data} onChange={changeData} />
    </Concursos>
  );
}
