import type { PrototypeConcurso } from "./readingPrototypeData.js";

export type Paragraph = {
  readonly id: number;
  readonly heading: boolean;
  readonly label: string;
  readonly value: string;
};

export type Facet = "prazo" | "preco" | "habilitacao" | "caucao" | "alteracao";

export const facets: readonly {
  readonly key: Facet;
  readonly name: string;
  readonly question: string;
  readonly term: string;
  readonly mark: string;
  readonly matches: RegExp;
}[] = [
  {
    key: "prazo",
    name: "Prazos",
    question: "Que prazos tenho?",
    term: "prazo",
    mark: "bg-accent-soft",
    matches: /^Prazo (para apresentação das propostas|de execução do contrato):/,
  },
  {
    key: "preco",
    name: "Preço",
    question: "Qual é o preço base?",
    term: "preço",
    mark: "bg-panel2 shadow-[inset_3px_0_0_var(--color-fg)]",
    matches: /^(Preço base s\/IVA|Valor do preço base do procedimento):/,
  },
  {
    key: "habilitacao",
    name: "Habilitação",
    question: "Que habilitação preciso?",
    term: "alvará",
    mark: "bg-line",
    matches: /^Habilitação |alvará/i,
  },
  {
    key: "caucao",
    name: "Caução",
    question: "É preciso caução?",
    term: "caução",
    mark: "bg-line",
    matches: /^[^:]*caução/i,
  },
  {
    key: "alteracao",
    name: "Alterações",
    question: "O que mudou nesta alteração?",
    term: "altera",
    mark: "bg-accent-soft",
    matches: /^(Motivo da Alteração|Descrição das Alterações):/,
  },
];

const headingLine = /^\d{1,2} - \p{Lu}/u;

const labelledLine = /^([^:]{1,120}):(?: (.*))?$/;

const ownLine = /\?(?: |$)|^(?:Classificação CPV|Objeto principal)/;

const answered = /\? (?:Sim|Não)$/;

type Draft = { readonly heading: boolean; readonly text: string };

function joined(previous: string, next: string) {
  return previous.includes("http") && !next.includes(" ") ? previous + next : `${previous} ${next}`;
}

function startsParagraph(line: string, last: Draft) {
  if (headingLine.test(line) || labelledLine.test(line) || ownLine.test(line)) return true;

  if (last.heading) return line !== line.toLocaleUpperCase("pt-PT");

  return answered.test(last.text);
}

function draftsOf(texto: string): Draft[] {
  const drafts: Draft[] = [];

  for (const line of texto.split("\n")) {
    const last = drafts.at(-1);
    const heading = headingLine.test(line);

    if (last === undefined || startsParagraph(line, last)) drafts.push({ heading, text: line });
    else drafts[drafts.length - 1] = { heading: last.heading, text: joined(last.text, line) };
  }

  return drafts;
}

function fieldsOf(concurso: PrototypeConcurso): string {
  const fact = (label: string) => concurso.factos.find((each) => each.label === label)?.value;

  return [
    "1 - ENTIDADE ADJUDICANTE",
    `Designação da entidade adjudicante: ${fact("Entidade adjudicante")}`,
    "6 - OBJETO DO CONTRATO",
    `Designação do contrato: ${concurso.titulo}`,
    ...concurso.lotes.flatMap((lote) => [
      `Lote: ${lote.numero}`,
      `Descrição do Lote: ${lote.obra}`,
      `Preço base s/IVA: ${lote.valor}`,
      `Prazo de execução do contrato: ${lote.prazo}`,
      `Freguesia: ${lote.freguesia}, ${lote.concelho}`,
    ]),
    "13 - CONDIÇÕES DE APRESENTAÇÃO",
    `Plataforma eletrónica: ${fact("Plataforma")}`,
    `Prazo para apresentação das propostas: ${fact("Prazo de entrega")}`,
    ...concurso.anuncios.flatMap((anuncio) =>
      anuncio.motivo
        ? [
            "29 - ALTERAÇÃO",
            `Motivo da Alteração: ${anuncio.motivo}`,
            `Descrição das Alterações: ${anuncio.descricao ?? "—"}`,
          ]
        : [],
    ),
  ].join("\n");
}

export function paragraphsOf(concurso: PrototypeConcurso): readonly Paragraph[] {
  return draftsOf(concurso.texto ?? fieldsOf(concurso)).map(({ heading, text }, id) => {
    const match = heading ? null : labelledLine.exec(text);

    return {
      id,
      heading,
      label: match?.[1] ?? "",
      value: match ? (match[2] ?? "") : text,
    };
  });
}

export function facetOf(paragraph: Paragraph): Facet | undefined {
  if (paragraph.heading) return undefined;

  return facets.find((facet) => facet.matches.test(quoteOf(paragraph)))?.key;
}

export function quoteOf(paragraph: Paragraph) {
  return paragraph.label ? `${paragraph.label}: ${paragraph.value}` : paragraph.value;
}
