import { prototypeConcursos } from "./readingPrototypeData.js";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { worstCaseConcursos } from "./readingPrototypeWorstData.js";

const buildings = "Edifícios e património construído";
const roads = "Vias de comunicação, obras de urbanização e outras infraestruturas";
const water = "Obras hidráulicas";

const inventedLotes = [
  {
    obra: "Escola Básica do Outeiro: substituição da cobertura, fachadas e caixilharias",
    valor: "640 000 €",
    prazo: "240 dias",
    freguesia: "Outeiro",
    distancia: "12 km",
    categoria: buildings,
  },
  {
    obra: "Escola Básica da Ribeira: substituição da cobertura e remoção de fibrocimento",
    valor: "415 000 €",
    prazo: "120 dias",
    freguesia: "Ribeira de Cima",
    distancia: "17 km",
    categoria: buildings,
  },
  {
    obra: "Parque infantil e arranjos exteriores do Jardim de Infância",
    valor: "198 500 €",
    prazo: "120 dias",
    freguesia: "União das freguesias de Santa Maria e São Tiago",
    distancia: "9 km",
    categoria: roads,
  },
  {
    obra: "Estrada municipal 512, entre o Outeiro e a Ribeira: repavimentação, drenagem e sinalização",
    valor: "1 275 000 €",
    prazo: "240 dias",
    freguesia: "Outeiro",
    distancia: "12 km",
    categoria: roads,
  },
  {
    obra: "Caminho do Vale: muro de suporte",
    valor: "86 000 €",
    prazo: "120 dias",
    freguesia: "Outeiro",
    distancia: "12 km",
    categoria: roads,
  },
  {
    obra: "Abrigo de passageiros",
    valor: "24 000 €",
    prazo: "120 dias",
    freguesia: "Outeiro",
    distancia: "12 km",
    categoria: roads,
  },
  {
    obra: "Abrigo de passageiros",
    valor: "24 000 €",
    prazo: "120 dias",
    freguesia: "Outeiro",
    distancia: "12 km",
    categoria: roads,
  },
  {
    obra: "Rede de abastecimento de água: substituição de 14 km de condutas em fibrocimento",
    valor: "2 340 000 €",
    prazo: "365 dias",
    freguesia: "Ribeira de Cima",
    distancia: "17 km",
    categoria: water,
  },
  {
    obra: "Estação elevatória de águas residuais do Outeiro",
    valor: "312 750 €",
    prazo: "—",
    freguesia: "Outeiro",
    distancia: "12 km",
    categoria: water,
  },
];

const inventedConcurso: PrototypeConcurso = {
  titulo:
    "Exemplo inventado: requalificação de escolas, estradas e redes de água do concelho de Vale Fictício",
  valor: "5 315 250 €",
  distancia: "9–17 km",
  concelho: "Vale Fictício",
  anuncios: [
    {
      tipo: "Anúncio",
      numero: "INVENTADO-1/2026",
      data: "02/11/2026",
      motivo: "",
      ligacao: "https://dre.example.test/anuncios/INVENTADO-1-2026",
    },
    {
      tipo: "Alteração",
      numero: "INVENTADO-2/2026",
      data: "20/11/2026",
      motivo: "Prorrogação do prazo de entrega",
      descricao:
        "O prazo de entrega das propostas passa de 4 para 18 de dezembro de 2026, na sequência dos esclarecimentos prestados sobre o lote 8.",
      ligacao: "https://dre.example.test/anuncios/INVENTADO-2-2026",
    },
  ],
  lotes: inventedLotes.map((lote, index) => ({
    ...lote,
    numero: String(index + 1),
    avisos: [],
    distrito: "Distrito inventado",
    concelho: "Vale Fictício",
    origem: "CPV",
  })),
  factos: [
    { label: "Entidade adjudicante", value: "Município de Vale Fictício (inventado)" },
    { label: "Publicação", value: "02/11/2026" },
    { label: "Prazo de entrega", value: "18/12/2026 17:00" },
    { label: "Plataforma", value: "Plataforma de demonstração" },
    { label: "Estado", value: "Aberto" },
  ],
};

const manyChangesConcurso: PrototypeConcurso = {
  ...inventedConcurso,
  titulo: "Exemplo inventado (muitas alterações): reabilitação da rede viária de Vale Fictício",
  anuncios: [
    {
      tipo: "Anúncio",
      numero: "INVENTADO-10/2026",
      data: "01/09/2026",
      motivo: "",
      ligacao: "https://dre.example.test/anuncios/INVENTADO-10-2026",
    },
    {
      tipo: "Alteração",
      numero: "INVENTADO-11/2026",
      data: "18/09/2026",
      motivo: "Retificação de mapa de quantidades",
      descricao: "Corrigidas as medições de drenagem pluvial no troço norte.",
      ligacao: "https://dre.example.test/anuncios/INVENTADO-11-2026",
    },
    {
      tipo: "Alteração",
      numero: "INVENTADO-12/2026",
      data: "05/10/2026",
      motivo: "Prorrogação do prazo de entrega",
      descricao: "O prazo de entrega passa de 15 de outubro para 12 de novembro de 2026.",
      ligacao: "https://dre.example.test/anuncios/INVENTADO-12-2026",
    },
    {
      tipo: "Alteração",
      numero: "INVENTADO-13/2026",
      data: "29/10/2026",
      motivo: "Esclarecimentos e erros e omissões",
      descricao: "Aceites pedidos de esclarecimento sobre sinalização e pavimentação.",
      ligacao: "https://dre.example.test/anuncios/INVENTADO-13-2026",
    },
    {
      tipo: "Alteração",
      numero: "INVENTADO-14/2026",
      data: "20/11/2026",
      motivo: "Nova prorrogação do prazo de entrega",
      descricao: "Novo prazo de entrega fixado em 18 de dezembro de 2026 às 17:00.",
      ligacao: "https://dre.example.test/anuncios/INVENTADO-14-2026",
    },
  ],
};

export const mixDatasets = {
  demo: prototypeConcursos,
  worst: [...worstCaseConcursos, inventedConcurso, manyChangesConcurso],
};
