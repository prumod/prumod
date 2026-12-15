import type { CategoriaId } from "@prumod/shared/categorias";
import type { RecolhaRun } from "@prumod/shared/recolha";
import type { ConcursoSeed, DiscoverySeed, LoteSeed, PlaceSeed } from "./discoverySeed.js";

// A fixed, invented dataset for the local development database (`bun run dev:db`). Every entidade,
// concurso and number is fictional, and the links point to `.test` domains. The lotes lie around
// Leiria, where `bun run dev:db` puts the company, with a few farther away so the search radius
// has something to leave out. Dates are days from today, so the dataset keeps open prazos and a
// recent recolha whenever it is seeded, and stays the same during a day.

/** Where `bun run dev:db` puts the company: Leiria. */
const LEIRIA = { latitude: 39.7436, longitude: -8.8071 };

const RECOLHA_DAYS = 14;

type Alteracao = {
  /** Days from today, negative for the past. */
  published: number;
  motivo: string;
  descricao: string;
};

type Obra = {
  /** The lote's own title; without one, the concurso's. */
  obra?: string;
  place: PlaceSeed;
  euros: number | null;
  prazoDias: number | null;
  categoria: CategoriaId | null;
};

type Entry = {
  titulo: string;
  entidade: string;
  plataforma?: string;
  /** Days from today, negative for the past. */
  published: number;
  /** Days from today at 17:00, or null for «Prazo de entrega não indicado no anúncio». */
  deadline: number | null;
  intencaoCancelamento?: boolean;
  lotesAlterados?: boolean;
  alteracoes?: Alteracao[];
  obras: Obra[];
};

const VALE_DO_SOL = "Município de Vale do Sol";
const SERRA_DOURADA = "Município de Serra Dourada";
const RIBEIRA_ALTA = "Câmara Municipal de Ribeira Alta";
const PLANICIE = "Águas da Planície, E.M.";
const LITORAL = "Infraestruturas do Litoral Centro, S.A.";
const MONTE_VERDE = "Junta de Freguesia de Monte Verde";
const VALE_FUNDO = "Serviços de Saúde de Vale Fundo, E.P.E.";
const HABITACAO = "Habitação Pública do Centro, E.P.E.";
const CHARNECA = "Comunidade Intermunicipal da Charneca Verde";
const POLITECNICO = "Universidade Politécnica de Pinhal Alto";

const DEMO = "Plataforma de Contratação Demo";
const CONTRATA = "ContrataFácil (demonstração)";

const leiria = (freguesia: string): PlaceSeed => ({
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia,
});

const at = (concelho: string, freguesia: string, distrito = "Leiria"): PlaceSeed => ({
  distrito,
  concelho,
  freguesia,
});

const entries: Entry[] = [
  // Open, inside the default radius of 50 km.
  {
    titulo: "Requalificação da Rua das Oliveiras e envolvente",
    entidade: VALE_DO_SOL,
    plataforma: DEMO,
    published: -6,
    deadline: 9,
    obras: [
      {
        place: leiria("União das freguesias de Leiria, Pousos, Barreira e Cortes"),
        euros: 380_000,
        prazoDias: 180,
        categoria: "2",
      },
    ],
  },
  {
    titulo: "Ampliação da Escola Básica do Pinhal",
    entidade: VALE_DO_SOL,
    plataforma: DEMO,
    published: -4,
    deadline: 16,
    obras: [
      {
        obra: "Ampliação da Escola Básica do Pinhal: edifício novo",
        place: leiria("União das freguesias de Marrazes e Barosa"),
        euros: 1_200_000,
        prazoDias: 365,
        categoria: "1",
      },
      {
        obra: "Ampliação da Escola Básica do Pinhal: campo de jogos",
        place: leiria("União das freguesias de Marrazes e Barosa"),
        euros: 210_000,
        prazoDias: 120,
        categoria: "5",
      },
    ],
  },
  {
    titulo: "Reforço do abastecimento de água em Santa Catarina da Serra",
    entidade: PLANICIE,
    plataforma: CONTRATA,
    published: -9,
    deadline: 5,
    lotesAlterados: true,
    alteracoes: [
      {
        published: -7,
        motivo: "Retificação do preço base",
        descricao: "O preço base do lote 1 passa de 510 000 € para 540 000 €.",
      },
      {
        published: -3,
        motivo: "Esclarecimentos aos concorrentes",
        descricao: "Foram introduzidos esclarecimentos ao caderno de encargos do lote 1.",
      },
    ],
    obras: [
      {
        place: leiria("União das freguesias de Santa Catarina da Serra e Chainça"),
        euros: 540_000,
        prazoDias: 240,
        categoria: "3",
      },
    ],
  },
  {
    titulo: "Rede de drenagem de águas pluviais da Marinha Grande Nascente",
    entidade: SERRA_DOURADA,
    plataforma: DEMO,
    published: -5,
    deadline: 21,
    obras: [
      {
        place: at("Marinha Grande", "Marinha Grande"),
        euros: 890_000,
        prazoDias: 300,
        categoria: "3",
      },
    ],
  },
  {
    titulo: "Pavilhão multiusos de Vieira",
    entidade: SERRA_DOURADA,
    published: -2,
    deadline: 30,
    obras: [
      {
        place: at("Marinha Grande", "Vieira de Leiria"),
        euros: 2_400_000,
        prazoDias: 540,
        categoria: "1",
      },
    ],
  },
  {
    titulo: "Reabilitação da Casa da Cultura de Ribeira Alta",
    entidade: RIBEIRA_ALTA,
    plataforma: CONTRATA,
    published: -11,
    deadline: 3,
    alteracoes: [
      {
        published: -4,
        motivo: "Prorrogação do prazo para apresentação de propostas",
        descricao: "O prazo para apresentação de propostas foi prorrogado em sete dias.",
      },
    ],
    obras: [{ place: at("Pombal", "Pombal"), euros: 760_000, prazoDias: 270, categoria: "1" }],
  },
  {
    titulo: "Pavimentação de caminhos agrícolas da Charneca Verde",
    entidade: CHARNECA,
    plataforma: DEMO,
    published: -3,
    deadline: 18,
    obras: [
      {
        obra: "Caminhos agrícolas: lote Norte",
        place: at("Pombal", "Carnide"),
        euros: 120_000,
        prazoDias: 90,
        categoria: "2",
      },
      {
        obra: "Caminhos agrícolas: lote Centro",
        place: at("Pombal", "Redinha"),
        euros: 95_000,
        prazoDias: 75,
        categoria: "2",
      },
      {
        obra: "Caminhos agrícolas: lote Sul",
        place: at("Pombal", "Meirinhas"),
        euros: null,
        prazoDias: 60,
        categoria: "2",
      },
    ],
  },
  {
    titulo: "Remodelação do Centro de Saúde de Vale Fundo",
    entidade: VALE_FUNDO,
    published: -8,
    deadline: 12,
    obras: [{ place: at("Batalha", "Batalha"), euros: 1_100_000, prazoDias: 330, categoria: "1" }],
  },
  {
    titulo: "Iluminação pública LED nas serras",
    entidade: SERRA_DOURADA,
    plataforma: CONTRATA,
    published: -1,
    deadline: 25,
    obras: [
      {
        obra: "Iluminação pública LED: Mira de Aire",
        place: at("Porto de Mós", "Mira de Aire"),
        euros: 310_000,
        prazoDias: 90,
        categoria: "4",
      },
      {
        obra: "Iluminação pública LED: Pedreiras",
        place: at("Porto de Mós", "Pedreiras"),
        euros: 270_000,
        prazoDias: 90,
        categoria: "4",
      },
    ],
  },
  {
    titulo: "Subestação e rede elétrica do Parque Industrial da Benedita",
    entidade: LITORAL,
    plataforma: DEMO,
    published: -7,
    deadline: 28,
    obras: [
      { place: at("Alcobaça", "Benedita"), euros: 3_200_000, prazoDias: 420, categoria: "4" },
    ],
  },
  {
    titulo: "Ciclovia da Várzea",
    entidade: RIBEIRA_ALTA,
    published: -10,
    deadline: 7,
    obras: [
      {
        obra: "Ciclovia da Várzea: troço de Cela",
        place: at("Alcobaça", "Cela"),
        euros: 450_000,
        prazoDias: 150,
        categoria: "2",
      },
      {
        obra: "Ciclovia da Várzea: troço de Évora de Alcobaça",
        place: at("Alcobaça", "Évora de Alcobaça"),
        euros: 380_000,
        prazoDias: 150,
        categoria: "2",
      },
    ],
  },
  {
    titulo: "Ponte pedonal sobre a Ribeira dos Moinhos",
    entidade: MONTE_VERDE,
    plataforma: CONTRATA,
    published: -5,
    deadline: 14,
    obras: [
      { place: at("Ourém", "Fátima", "Santarém"), euros: 650_000, prazoDias: 200, categoria: "2" },
    ],
  },
  {
    titulo: "Estação elevatória de águas residuais de Ansião",
    entidade: PLANICIE,
    published: -2,
    deadline: 19,
    obras: [{ place: at("Ansião", "Ansião"), euros: 430_000, prazoDias: 180, categoria: "3" }],
  },
  {
    titulo: "Habitação de renda acessível no Casal da Ribeira",
    entidade: HABITACAO,
    plataforma: DEMO,
    published: -6,
    deadline: 35,
    obras: [
      {
        place: leiria("União das freguesias de Santa Eufémia e Boa Vista"),
        euros: 4_800_000,
        prazoDias: 600,
        categoria: "1",
      },
    ],
  },

  // Open, outside the default radius.
  {
    titulo: "Requalificação do Mercado Municipal de Salir",
    entidade: VALE_DO_SOL,
    published: -4,
    deadline: 17,
    obras: [
      {
        place: at(
          "Caldas da Rainha",
          "União das freguesias de Caldas da Rainha - Santo Onofre e Serra do Bouro",
        ),
        euros: 1_500_000,
        prazoDias: 360,
        categoria: "1",
      },
    ],
  },
  {
    titulo: "Pavilhão desportivo da Escola Secundária do Cabedelo",
    entidade: POLITECNICO,
    plataforma: DEMO,
    published: -9,
    deadline: 10,
    obras: [
      {
        place: at("Figueira da Foz", "Buarcos", "Coimbra"),
        euros: 980_000,
        prazoDias: 240,
        categoria: "1",
      },
    ],
  },
  {
    titulo: "Circular urbana de Coimbra Norte",
    entidade: LITORAL,
    published: -3,
    deadline: 40,
    obras: [
      {
        place: at("Coimbra", "Almalaguês", "Coimbra"),
        euros: 5_600_000,
        prazoDias: 720,
        categoria: "2",
      },
    ],
  },
  {
    titulo: "Edifício de laboratórios do Politécnico de Pinhal Alto",
    entidade: POLITECNICO,
    published: -12,
    deadline: 22,
    obras: [
      {
        place: at("Aveiro", "Esgueira", "Aveiro"),
        euros: 7_300_000,
        prazoDias: 800,
        categoria: "1",
      },
    ],
  },
  {
    titulo: "Reabilitação do cais de Santa Luzia",
    entidade: CHARNECA,
    plataforma: CONTRATA,
    published: -1,
    deadline: 26,
    obras: [
      {
        place: at("Faro", "Conceição", "Faro"),
        euros: 2_100_000,
        prazoDias: 330,
        categoria: "3",
      },
    ],
  },

  // The prazo has ended.
  {
    titulo: "Substituição das coberturas do pavilhão gimnodesportivo de Amor",
    entidade: VALE_DO_SOL,
    published: -13,
    deadline: -3,
    obras: [{ place: leiria("Amor"), euros: 285_000, prazoDias: 120, categoria: "1" }],
  },
  {
    titulo: "Arruamentos do loteamento do Vale de Caranguejeira",
    entidade: MONTE_VERDE,
    plataforma: DEMO,
    published: -13,
    deadline: -10,
    obras: [{ place: leiria("Caranguejeira"), euros: 160_000, prazoDias: 100, categoria: "2" }],
  },
  {
    titulo: "Remodelação do edifício dos Paços do Concelho de Ribeira Alta",
    entidade: RIBEIRA_ALTA,
    published: -12,
    deadline: -1,
    alteracoes: [
      {
        published: -8,
        motivo: "Prorrogação do prazo para apresentação de propostas",
        descricao: "O prazo foi prorrogado até ao dia indicado neste anúncio.",
      },
    ],
    obras: [{ place: at("Batalha", "São Mamede"), euros: 890_000, prazoDias: 240, categoria: "1" }],
  },

  // «Prazo de entrega não indicado no anúncio».
  {
    titulo: "Manutenção de espaços verdes da Maceira",
    entidade: MONTE_VERDE,
    published: -7,
    deadline: null,
    obras: [{ place: leiria("Maceira"), euros: null, prazoDias: null, categoria: "5" }],
  },
  {
    titulo: "Conservação do parque escolar de Guia",
    entidade: VALE_DO_SOL,
    plataforma: CONTRATA,
    published: -10,
    deadline: null,
    obras: [{ place: at("Pombal", "Guia"), euros: 140_000, prazoDias: 60, categoria: null }],
  },

  // Intenção de cancelamento.
  {
    titulo: "Requalificação da frente ribeirinha do Lis",
    entidade: VALE_DO_SOL,
    plataforma: DEMO,
    published: -9,
    deadline: 4,
    intencaoCancelamento: true,
    obras: [
      {
        place: leiria("União das freguesias de Leiria, Pousos, Barreira e Cortes"),
        euros: 1_750_000,
        prazoDias: 420,
        categoria: "2",
      },
    ],
  },

  // Lotes that the anúncio places broadly, or not at all.
  {
    titulo: "Conservação corrente das estradas municipais",
    entidade: SERRA_DOURADA,
    published: -3,
    deadline: 12,
    obras: [
      {
        place: { unplaced: "variosLocais" },
        euros: 600_000,
        prazoDias: 365,
        categoria: "2",
      },
    ],
  },
  {
    titulo: "Eficiência energética em edifícios públicos",
    entidade: CHARNECA,
    published: -5,
    deadline: 20,
    obras: [
      {
        place: { unplaced: "localizacaoDesconhecida" },
        euros: 920_000,
        prazoDias: 210,
        categoria: "4",
      },
    ],
  },
  {
    titulo: "Reparação de passeios em todo o concelho",
    entidade: VALE_DO_SOL,
    published: -2,
    deadline: 15,
    obras: [{ place: leiria("Todas"), euros: 350_000, prazoDias: 180, categoria: "2" }],
  },
  {
    titulo: "Sinalização vertical em todo o distrito",
    entidade: LITORAL,
    plataforma: DEMO,
    published: -6,
    deadline: 23,
    obras: [{ place: at("Todos", "Todas"), euros: 410_000, prazoDias: 150, categoria: "5" }],
  },
  {
    titulo: "Acordo-quadro de manutenção de equipamentos elétricos",
    entidade: LITORAL,
    published: -8,
    deadline: 33,
    obras: [{ place: at("Todos", "Todas", "Todos"), euros: null, prazoDias: null, categoria: "4" }],
  },
  {
    titulo: "Zona industrial de Pombal: infraestruturas",
    entidade: CHARNECA,
    published: -4,
    deadline: 11,
    obras: [
      {
        place: at("Pombal", "Zona industrial (freguesia não identificada)"),
        euros: 1_300_000,
        prazoDias: 280,
        categoria: "2",
      },
    ],
  },
];

const day = (today: Date, offset: number) => {
  const instant = new Date(today);

  instant.setUTCDate(instant.getUTCDate() + offset);

  return instant;
};

const dateOf = (today: Date, offset: number) => day(today, offset).toISOString().slice(0, 10);

const deadlineOf = (today: Date, offset: number | null) =>
  offset === null ? null : new Date(day(today, offset).getTime() + 17 * 3_600_000);

/** The numero and link of a seeded anúncio: invented, and a link to a `.test` domain. */
const anuncioOf = (numero: string) => ({
  numero,
  link: `https://dre.example.test/anuncios/${numero.replace("/", "-")}`,
});

function concursoOf(entry: Entry, index: number, today: Date): ConcursoSeed {
  const original = anuncioOf(`D-${1000 + index}/2026`);

  return {
    entidade: entry.entidade,
    plataforma: entry.plataforma ?? null,
    texto: `Anúncio fictício, criado por bun run dev:db. Entidade adjudicante: ${entry.entidade}. Objeto: ${entry.titulo}.`,
    publicationDate: dateOf(today, entry.published),
    deadline: deadlineOf(today, entry.deadline),
    intencaoCancelamento: entry.intencaoCancelamento ?? false,
    lotesAlterados: entry.lotesAlterados ?? false,
    anuncios: [
      {
        altera: false,
        ...original,
        publicationDate: dateOf(today, entry.published),
        motivo: null,
      },
      ...(entry.alteracoes ?? []).map((alteracao, order) => ({
        altera: true,
        ...anuncioOf(`D-${2000 + index * 10 + order}/2026`),
        publicationDate: dateOf(today, alteracao.published),
        motivo: alteracao.motivo,
        descricaoAlteracoes: alteracao.descricao,
      })),
    ],
  };
}

function lotesOf(entry: Entry): LoteSeed[] {
  return entry.obras.map((obra, order) => ({
    concurso: entry.titulo,
    numero: order + 1,
    obra: obra.obra ?? entry.titulo,
    place: obra.place,
    valorCents: obra.euros === null ? null : obra.euros * 100,
    prazoExecucaoDias: obra.prazoDias,
    categoria: obra.categoria,
  }));
}

/**
 * The recolha of each of the last days, as the collector would have left it: the anúncios the
 * concursos seeded for that day, none on a day without one, and a failed run on one day.
 */
function recolhasOf(concursos: ReadonlyMap<string, ConcursoSeed>, today: Date) {
  const countByDate = new Map<string, number>();

  for (const anuncio of [...concursos.values()].flatMap((concurso) => concurso.anuncios))
    countByDate.set(anuncio.publicationDate, (countByDate.get(anuncio.publicationDate) ?? 0) + 1);

  return new Map(
    Array.from({ length: RECOLHA_DAYS }, (_, back): [string, RecolhaRun] => {
      const date = dateOf(today, -back);

      return [
        date,
        back === 4
          ? { lastOutcome: "failed", empreitadaAnuncios: 0 }
          : { lastOutcome: "ok", empreitadaAnuncios: countByDate.get(date) ?? 0 },
      ];
    }),
  );
}

/**
 * The fictional discovery data for the local database: concursos with their anúncios and
 * alterações, their lotes in several states, places, values and prazos, and the recolhas of the
 * last two weeks. `now` fixes the day the dates count from, so the same day gives the same data.
 */
export function localDiscoverySeed(now: Date): DiscoverySeed {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const concursos = new Map(
    entries.map((entry, index) => [entry.titulo, concursoOf(entry, index, today)]),
  );

  return {
    company: { location: LEIRIA },
    concursos,
    lotes: entries.flatMap(lotesOf),
    recolhas: recolhasOf(concursos, today),
  };
}
