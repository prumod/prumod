import { useEffect, useState } from "react";

type Variant = "A" | "B" | "C";

const variants: readonly { key: Variant; name: string }[] = [
  { key: "A", name: "Lista + leitura" },
  { key: "B", name: "Leitor focado" },
  { key: "C", name: "Dossier estruturado" },
];

const tender = {
  title: "Reabilitação energética da Escola Básica de Leiria",
  entity: "Município de Leiria",
  published: "Publicado em 12 dez 2026",
  deadline: "Entrega até 20 jan 2027, 17:00",
  value: "1 240 000 €",
  distance: "8,4 km",
  status: "Aberto",
  summary:
    "Empreitada de reabilitação energética, incluindo isolamento de fachadas, substituição de caixilharias e instalação de produção solar fotovoltaica.",
};

const lots = [
  { number: "01", name: "Reabilitação energética", value: "890 000 €", category: "Edifícios" },
  { number: "02", name: "Instalação fotovoltaica", value: "350 000 €", category: "Energia" },
];

const sections = [
  {
    title: "O que é necessário",
    body: "Execução coordenada de isolamento térmico, caixilharia, cobertura e sistemas solares, com trabalhos em edifício escolar em funcionamento.",
  },
  {
    title: "Prazos e condições",
    body: "A proposta deve ser entregue até 20 de janeiro de 2027 às 17:00. O prazo previsto de execução é de 420 dias.",
  },
  {
    title: "Documentos de origem",
    body: "Programa do procedimento, caderno de encargos, mapa de quantidades e anúncio de alteração estão disponíveis na fonte oficial.",
  },
];

function TrustLine() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      <span>{tender.entity}</span>
      <span>{tender.published}</span>
      <span>Fonte oficial verificada</span>
    </div>
  );
}

function FactStrip() {
  return (
    <dl className="grid grid-cols-2 gap-3 border-y border-line py-3 text-sm sm:grid-cols-4">
      <div>
        <dt className="text-xs text-muted">Valor anunciado</dt>
        <dd className="m-0 font-semibold tabular-nums">{tender.value}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">Prazo de entrega</dt>
        <dd className="m-0 font-semibold">20 jan 2027</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">Distância</dt>
        <dd className="m-0 font-semibold tabular-nums">{tender.distance}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">Estado</dt>
        <dd className="m-0 font-semibold text-accent">{tender.status}</dd>
      </div>
    </dl>
  );
}

function VariantA({ onAction }: { onAction: (text: string) => void }) {
  const [selected, setSelected] = useState("01");

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(16rem,0.42fr)_minmax(0,1fr)]">
      <aside className="rounded-lg border border-line bg-panel p-4">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="m-0 text-xs font-semibold uppercase tracking-wide text-muted">
              Resultados
            </p>
            <p className="m-0 text-sm text-muted">12 concursos dentro do raio</p>
          </div>
          <button
            className="rounded-md border border-line bg-panel2 px-2 py-1 text-xs"
            onClick={() => onAction("Ordenação aberta")}
          >
            Ordenar
          </button>
        </div>
        <div className="grid gap-2">
          {[
            tender,
            {
              ...tender,
              title: "Pavilhão municipal de Santa Clara",
              value: "620 000 €",
              distance: "14,2 km",
            },
            {
              ...tender,
              title: "Centro de saúde de Marrazes",
              value: "410 000 €",
              distance: "18,1 km",
            },
          ].map((item, index) => (
            <button
              key={item.title}
              className={`rounded-md border p-3 text-left ${index === 0 ? "border-accent bg-accent-soft" : "border-line bg-panel hover:bg-panel2"}`}
              onClick={() => onAction(`Concurso ${index + 1} selecionado`)}
            >
              <span className="block text-sm font-semibold">{item.title}</span>
              <span className="mt-1 block text-xs text-muted">
                {item.entity} · {item.distance}
              </span>
              <span className="mt-2 block text-xs font-semibold tabular-nums">
                {item.value} · {item.deadline}
              </span>
            </button>
          ))}
        </div>
      </aside>
      <article className="rounded-lg border border-line bg-panel p-5 sm:p-7">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="m-0 text-xs font-semibold uppercase tracking-wide text-accent">
              {tender.status} · {tender.distance}
            </p>
            <h1 className="mt-2 mb-2 max-w-[28ch] text-3xl font-semibold leading-tight">
              {tender.title}
            </h1>
            <TrustLine />
          </div>
          <button
            className="rounded-md bg-accent px-3 py-2 text-xs font-semibold text-onaccent"
            onClick={() => onAction("Fonte oficial aberta")}
          >
            Abrir fonte
          </button>
        </div>
        <FactStrip />
        <section className="mt-6 max-w-[68ch]">
          <h2 className="mb-2 text-lg font-semibold">Resumo</h2>
          <p className="m-0 text-base leading-7">{tender.summary}</p>
        </section>
        <section className="mt-7">
          <h2 className="mb-2 text-lg font-semibold">Lotes</h2>
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="min-w-full text-sm">
              <thead>
                <tr>
                  {["Lote", "Objeto", "Categoria", "Valor"].map((x) => (
                    <th className="text-xs text-muted" key={x}>
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lots.map((lot) => (
                  <tr
                    key={lot.number}
                    className={selected === lot.number ? "bg-accent-soft" : ""}
                    onClick={() => {
                      setSelected(lot.number);
                      onAction(`Lote ${lot.number} selecionado`);
                    }}
                  >
                    <td className="tabular-nums">{lot.number}</td>
                    <td>{lot.name}</td>
                    <td>{lot.category}</td>
                    <td className="tabular-nums">{lot.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </article>
    </div>
  );
}

function VariantB({ onAction }: { onAction: (text: string) => void }) {
  return (
    <article className="mx-auto max-w-4xl rounded-lg border border-line bg-panel px-5 py-7 sm:px-12 sm:py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <p className="m-0 text-xs font-semibold uppercase tracking-wide text-accent">
            Concurso · {tender.status}
          </p>
          <p className="m-0 mt-1 text-xs text-muted">Leitura estimada · 4 min</p>
        </div>
        <div className="flex gap-2">
          <button
            className="rounded-md border border-line px-3 py-2 text-xs"
            onClick={() => onAction("Concurso guardado")}
          >
            Guardar
          </button>
          <button
            className="rounded-md bg-accent px-3 py-2 text-xs font-semibold text-onaccent"
            onClick={() => onAction("Fonte oficial aberta")}
          >
            Fonte oficial
          </button>
        </div>
      </div>
      <h1 className="mb-3 max-w-[24ch] text-4xl font-semibold leading-tight">{tender.title}</h1>
      <TrustLine />
      <div className="my-7 rounded-md bg-accent-soft p-5">
        <h2 className="mb-2 text-base font-semibold">Em poucas palavras</h2>
        <p className="m-0 max-w-[68ch] text-lg leading-8">{tender.summary}</p>
      </div>
      <FactStrip />
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="max-w-[68ch] text-base leading-7">
          <h2 className="mb-3 text-xl font-semibold">Porque pode interessar</h2>
          <p>
            O concurso combina trabalhos de reabilitação energética com uma instalação solar
            independente. A divisão em dois lotes permite avaliar uma candidatura parcial.
          </p>
          <p>
            O edifício permanece em funcionamento durante a intervenção. Confirme no caderno de
            encargos os requisitos de faseamento, segurança e coordenação com a direção da escola.
          </p>
          <h2 className="mt-8 mb-3 text-xl font-semibold">Lotes</h2>
          {lots.map((lot) => (
            <div className="mb-3 rounded-md border border-line p-4" key={lot.number}>
              <div className="flex justify-between gap-3">
                <strong>
                  Lote {lot.number} · {lot.name}
                </strong>
                <span className="tabular-nums">{lot.value}</span>
              </div>
              <p className="m-0 mt-2 text-sm text-muted">Categoria {lot.category}</p>
            </div>
          ))}
        </div>
        <aside className="h-fit rounded-md border border-line bg-panel2 p-4 text-sm">
          <p className="m-0 text-xs font-semibold uppercase tracking-wide text-muted">
            No seu radar
          </p>
          <p className="mt-3 mb-1 font-semibold">{tender.distance}</p>
          <p className="m-0 text-muted">Dentro do raio configurado</p>
          <hr className="my-4 border-line" />
          <p className="mb-1 font-semibold">{tender.deadline}</p>
          <p className="m-0 text-muted">Prazo a acompanhar</p>
        </aside>
      </div>
    </article>
  );
}

function VariantC({ onAction }: { onAction: (text: string) => void }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set([sections[0].title]));

  const toggle = (title: string) => {
    const next = new Set(open);

    if (next.has(title)) next.delete(title);
    else next.add(title);
    setOpen(next);
    onAction(`${title} ${next.has(title) ? "aberto" : "fechado"}`);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <article className="rounded-lg border border-line bg-panel p-5 sm:p-8">
        <div className="mb-6">
          <p className="m-0 text-xs font-semibold uppercase tracking-wide text-accent">
            Dossier de concurso
          </p>
          <h1 className="mt-2 mb-3 text-3xl font-semibold leading-tight">{tender.title}</h1>
          <TrustLine />
        </div>
        <FactStrip />
        <div className="mt-7 grid gap-2">
          {sections.map((section) => {
            const expanded = open.has(section.title);

            return (
              <section className="rounded-md border border-line" key={section.title}>
                <button
                  className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left font-semibold"
                  aria-expanded={expanded}
                  onClick={() => toggle(section.title)}
                >
                  <span>{section.title}</span>
                  <span aria-hidden="true">{expanded ? "−" : "+"}</span>
                </button>
                {expanded ? (
                  <p className="m-0 border-t border-line px-4 py-4 text-base leading-7">
                    {section.body}
                  </p>
                ) : null}
              </section>
            );
          })}
        </div>
        <div className="mt-7 rounded-md bg-panel2 p-4">
          <h2 className="mb-2 text-base font-semibold">Próxima ação</h2>
          <p className="m-0 text-sm text-muted">
            Rever o caderno de encargos e confirmar capacidade para os dois lotes antes de guardar
            uma decisão.
          </p>
          <button
            className="mt-3 rounded-md bg-accent px-3 py-2 text-xs font-semibold text-onaccent"
            onClick={() => onAction("Concurso marcado para rever")}
          >
            Marcar para rever
          </button>
        </div>
      </article>
      <aside className="h-fit rounded-lg border border-line bg-panel p-4">
        <h2 className="m-0 text-base font-semibold">Mapa do dossier</h2>
        <nav className="mt-4 grid gap-1 text-sm">
          <a href="#resumo">Resumo</a>
          <a href="#necessario">O que é necessário</a>
          <a href="#prazos">Prazos e condições</a>
          <a href="#documentos">Documentos de origem</a>
        </nav>
        <hr className="my-5 border-line" />
        <p className="m-0 text-xs text-muted">2 lotes · 3 secções · fonte oficial disponível</p>
      </aside>
    </div>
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
        event.target.matches("input, textarea, [contenteditable='true']")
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
        className="rounded-full px-2 text-panel hover:bg-muted"
        onClick={() => cycle(-1)}
      >
        ←
      </button>
      <span className="min-w-36 text-center font-semibold">
        PROTOTYPE · {current} ({variants[index].name})
      </span>
      <button
        aria-label="Variante seguinte"
        className="rounded-full px-2 text-panel hover:bg-muted"
        onClick={() => cycle(1)}
      >
        →
      </button>
    </div>
  );
}

export function ReadingPrototypePage() {
  const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const initial = params.get("variant");

  const [variant, setVariant] = useState<Variant>(
    initial === "B" || initial === "C" ? initial : "A",
  );

  const [lastAction, setLastAction] = useState("Nenhuma ação ainda");

  function changeVariant(next: Variant) {
    setVariant(next);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("variant", next);
    window.history.replaceState(null, "", nextUrl);
    setLastAction(`Variante ${next} selecionada`);
  }

  return (
    <div className="pb-20">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="m-0 text-xs font-semibold uppercase tracking-wide text-amber">
            Protótipo descartável
          </p>
          <p className="m-0 mt-1 text-xs text-muted">
            Pergunta: qual hierarquia torna um concurso longo mais fácil de ler e avaliar?
          </p>
        </div>
        <p role="status" className="m-0 text-xs text-muted">
          Estado: {lastAction}
        </p>
      </div>
      {variant === "A" ? <VariantA onAction={setLastAction} /> : null}
      {variant === "B" ? <VariantB onAction={setLastAction} /> : null}
      {variant === "C" ? <VariantC onAction={setLastAction} /> : null}
      <PrototypeSwitcher current={variant} onChange={changeVariant} />
    </div>
  );
}
