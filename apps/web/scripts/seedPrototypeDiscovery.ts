/// <reference types="node" />
import { createHash } from "node:crypto";
import { createDb } from "@prumod/db";
import { z } from "zod";
import {
  discoveryRowsOf,
  type ConcursoSeed,
  type LoteSeed,
  type SeedIds,
} from "../src/shared/modules/discovery/infra/outgoing/seed/discoverySeed.js";
import { insertDiscoveryRows } from "../src/shared/modules/discovery/infra/outgoing/seed/insertDiscoveryRows.server.js";
import { localDiscoverySeed } from "../src/shared/modules/discovery/infra/outgoing/seed/localDiscoverySeed.js";

const environment = z.object({ DATABASE_URL: z.string().min(1) }).parse(process.env);

const host = new URL(environment.DATABASE_URL).hostname;

if (!["db.localtest.me", "127.0.0.1", "localhost"].includes(host))
  throw new Error(`Prototype data goes only into a local database, not "${host}".`);

function uuidOf(key: string) {
  const bytes = createHash("sha1").update(`prototype-discovery:${key}`).digest().subarray(0, 16);

  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString("hex");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const ids: SeedIds = {
  concurso: (titulo) => uuidOf(`concurso:${titulo}`),
  lote: (titulo, numero) => uuidOf(`lote:${titulo}#${numero}`),
  anuncio: (titulo, numero) => uuidOf(`anuncio:${titulo}#${numero ?? ""}`),
  entidade: (designacao) => uuidOf(`entidade:${designacao}`),
};

const now = new Date();
const dayFromToday = (offset: number) => new Date(now.getTime() + offset * 86_400_000);
const dateOf = (offset: number) => dayFromToday(offset).toISOString().slice(0, 10);
const deadlineOf = (offset: number) => new Date(`${dateOf(offset)}T17:00:00Z`);

const anuncio = (numero: string, published: number) => ({
  numero,
  publicationDate: dateOf(published),
  link: `https://dre.example.test/anuncios/${numero.replace("/", "-")}`,
});

type Extra = {
  titulo: string;
  entidade: string;
  published: number;
  deadline: number;
  lotesAlterados?: boolean;
  alteracao?: { published: number; motivo: string; descricao: string };
  lotes: Omit<LoteSeed, "concurso" | "numero">[];
};

const coberturaGemea = {
  obra: "Substituição das coberturas de fibrocimento: bloco de salas de aula tipo P3",
  place: { distrito: "Leiria", concelho: "Leiria", freguesia: "Maceira" },
  valorCents: 18_500_000,
  prazoExecucaoDias: 120,
  categoria: "1",
} as const;

const extras: Extra[] = [
  {
    titulo: "Substituição de coberturas em três escolas básicas do concelho de Leiria",
    entidade: "Município de Vale do Sol",
    published: -6,
    deadline: 2,
    alteracao: {
      published: -1,
      motivo: "Prorrogação do prazo e retificação das peças do procedimento",
      descricao:
        "O prazo para apresentação das propostas foi prorrogado em oito dias, passando a terminar às 17:00 do dia indicado neste anúncio. Foi retificado o mapa de quantidades dos lotes 2 e 3: a área de painel sandwich com isolamento de 50 mm passa de 1 180 m² para 1 320 m² por edifício, e é acrescentado o encaminhamento de resíduos com fibras de amianto para operador licenciado, com entrega das guias eletrónicas de acompanhamento antes do auto de receção provisória. Passa a exigir-se alvará de remoção de materiais com amianto e plano de trabalhos aprovado pela Autoridade para as Condições do Trabalho.",
    },
    lotes: [
      {
        obra: "Substituição das coberturas e caleiras: escola básica dos Marrazes",
        place: {
          distrito: "Leiria",
          concelho: "Leiria",
          freguesia: "União das freguesias de Marrazes e Barosa",
        },
        valorCents: 24_000_000,
        prazoExecucaoDias: 150,
        categoria: "1",
      },
      coberturaGemea,
      coberturaGemea,
    ],
  },
  {
    titulo: "Repavimentação de estradas municipais em Pombal e limites do concelho",
    entidade: "Comunidade Intermunicipal da Charneca Verde",
    published: -2,
    deadline: 8,
    lotes: [
      {
        obra: "Repavimentação: estrada de Carnide",
        place: { distrito: "Leiria", concelho: "Pombal", freguesia: "Carnide" },
        valorCents: 32_000_000,
        prazoExecucaoDias: 90,
        categoria: "2",
      },
      {
        obra: "Repavimentação: estrada da Redinha",
        place: { distrito: "Leiria", concelho: "Pombal", freguesia: "Redinha" },
        valorCents: 27_500_000,
        prazoExecucaoDias: 75,
        categoria: "2",
      },
      {
        obra: "Repavimentação: troço norte, já fora do raio",
        place: { kmFromCompany: 63 },
        valorCents: 19_000_000,
        prazoExecucaoDias: 60,
        categoria: "2",
      },
    ],
  },
  {
    titulo: "Construção do Centro Cívico da Barreira",
    entidade: "Junta de Freguesia de Monte Verde",
    published: -5,
    deadline: 6,
    alteracao: {
      published: -2,
      motivo: "Retificação do preço base e do prazo de execução",
      descricao:
        "O preço base passa de 1 150 000 € para 1 235 000 € para incluir a rede de águas pluviais do logradouro e o posto de transformação. O prazo de execução passa de 300 para 360 dias. É substituído o projeto de estruturas, com nova solução de fundações indiretas na zona poente, e são acrescentados ao caderno de encargos os ensaios de carga das microestacas.",
    },
    lotes: [
      {
        obra: "Construção do Centro Cívico da Barreira: edifício, arranjos exteriores e infraestruturas",
        place: {
          distrito: "Leiria",
          concelho: "Leiria",
          freguesia: "União das freguesias de Leiria, Pousos, Barreira e Cortes",
        },
        valorCents: 123_500_000,
        prazoExecucaoDias: 360,
        categoria: "1",
      },
    ],
  },
];

function concursoOf(extra: Extra, index: number): ConcursoSeed {
  return {
    entidade: extra.entidade,
    plataforma: "Plataforma de Contratação Demo",
    texto: `Anúncio fictício do protótipo. Entidade adjudicante: ${extra.entidade}. Objeto: ${extra.titulo}.`,
    publicationDate: dateOf(extra.published),
    deadline: deadlineOf(extra.deadline),
    intencaoCancelamento: false,
    lotesAlterados: extra.lotesAlterados ?? false,
    anuncios: [
      { altera: false, motivo: null, ...anuncio(`P-${3000 + index}/2026`, extra.published) },
      ...(extra.alteracao === undefined
        ? []
        : [
            {
              altera: true,
              motivo: extra.alteracao.motivo,
              descricaoAlteracoes: extra.alteracao.descricao,
              ...anuncio(`P-${4000 + index}/2026`, extra.alteracao.published),
            },
          ]),
    ],
  };
}

const base = localDiscoverySeed(now);

const rows = discoveryRowsOf(
  {
    ...base,
    concursos: new Map([
      ...base.concursos,
      ...extras.map((extra, index): [string, ConcursoSeed] => [
        extra.titulo,
        concursoOf(extra, index),
      ]),
    ]),
    lotes: [
      ...base.lotes,
      ...extras.flatMap((extra) =>
        extra.lotes.map((lote, order) => ({ ...lote, concurso: extra.titulo, numero: order + 1 })),
      ),
    ],
  },
  ids,
);

await insertDiscoveryRows(createDb(environment), rows);

console.log(`Seeded ${rows.concursos.length} fictional concursos and ${rows.lotes.length} lotes.`);
