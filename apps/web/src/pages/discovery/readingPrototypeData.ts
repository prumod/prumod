export type PrototypeConcurso = {
  readonly titulo: string;
  readonly texto?: string;
  readonly valor: string;
  readonly distancia: string;
  readonly concelho: string;
  readonly factos: readonly { readonly label: string; readonly value: string }[];
  readonly anuncios: readonly {
    readonly tipo: string;
    readonly numero: string;
    readonly data: string;
    readonly motivo: string;
    readonly descricao?: string;
    readonly ligacao: string;
  }[];
  readonly lotes: readonly {
    readonly numero: string;
    readonly obra: string;
    readonly avisos: readonly string[];
    readonly categoria: string;
    readonly origem: string;
    readonly valor: string;
    readonly prazo: string;
    readonly distrito: string;
    readonly concelho: string;
    readonly freguesia: string;
    readonly distancia: string;
  }[];
};

export const prototypeConcursos: readonly PrototypeConcurso[] = [
  {
    titulo: "Iluminação pública LED nas serras",
    valor: "580 000 €",
    distancia: "18–24 km",
    concelho: "Porto de Mós",
    anuncios: [
      {
        tipo: "Anúncio",
        numero: "D-1008/2026",
        data: "17/12/2026",
        motivo: "",
        ligacao: "https://dre.example.test/anuncios/D-1008-2026",
      },
    ],
    lotes: [
      {
        numero: "1",
        obra: "Iluminação pública LED: Mira de Aire",
        avisos: [],
        valor: "310 000 €",
        prazo: "90 dias",
        distrito: "Leiria",
        concelho: "Porto de Mós",
        freguesia: "Mira de Aire",
        distancia: "24 km",
        categoria: "Instalações elétricas e mecânicas",
        origem: "CPV",
      },
      {
        numero: "2",
        obra: "Iluminação pública LED: Pedreiras",
        avisos: [],
        valor: "270 000 €",
        prazo: "90 dias",
        distrito: "Leiria",
        concelho: "Porto de Mós",
        freguesia: "Pedreiras",
        distancia: "18 km",
        categoria: "Instalações elétricas e mecânicas",
        origem: "CPV",
      },
    ],
    factos: [
      { label: "Entidade adjudicante", value: "Município de Serra Dourada" },
      { label: "Publicação", value: "17/12/2026" },
      { label: "Prazo de entrega", value: "12/01/2027 17:00" },
      { label: "Plataforma", value: "ContrataFácil (demonstração)" },
      { label: "Estado", value: "Aberto" },
    ],
  },
  {
    titulo: "Estação elevatória de águas residuais de Ansião",
    valor: "430 000 €",
    distancia: "41 km",
    concelho: "Ansião",
    anuncios: [
      {
        tipo: "Anúncio",
        numero: "D-1012/2026",
        data: "16/12/2026",
        motivo: "",
        ligacao: "https://dre.example.test/anuncios/D-1012-2026",
      },
    ],
    lotes: [
      {
        numero: "1",
        obra: "Estação elevatória de águas residuais de Ansião",
        avisos: [],
        valor: "430 000 €",
        prazo: "180 dias",
        distrito: "Leiria",
        concelho: "Ansião",
        freguesia: "Ansião",
        distancia: "41 km",
        categoria: "Obras hidráulicas",
        origem: "CPV",
      },
    ],
    factos: [
      { label: "Entidade adjudicante", value: "Águas da Planície, E.M." },
      { label: "Publicação", value: "16/12/2026" },
      { label: "Prazo de entrega", value: "06/01/2027 17:00" },
      { label: "Plataforma", value: "—" },
      { label: "Estado", value: "Aberto" },
    ],
  },
  {
    titulo: "Pavilhão multiusos de Vieira",
    valor: "2 400 000 €",
    distancia: "17 km",
    concelho: "Marinha Grande",
    anuncios: [
      {
        tipo: "Anúncio",
        numero: "D-1004/2026",
        data: "16/12/2026",
        motivo: "",
        ligacao: "https://dre.example.test/anuncios/D-1004-2026",
      },
    ],
    lotes: [
      {
        numero: "1",
        obra: "Pavilhão multiusos de Vieira",
        avisos: [],
        valor: "2 400 000 €",
        prazo: "540 dias",
        distrito: "Leiria",
        concelho: "Marinha Grande",
        freguesia: "Vieira de Leiria",
        distancia: "17 km",
        categoria: "Edifícios e património construído",
        origem: "CPV",
      },
    ],
    factos: [
      { label: "Entidade adjudicante", value: "Município de Serra Dourada" },
      { label: "Publicação", value: "16/12/2026" },
      { label: "Prazo de entrega", value: "17/01/2027 17:00" },
      { label: "Plataforma", value: "—" },
      { label: "Estado", value: "Aberto" },
    ],
  },
  {
    titulo: "Reparação de passeios em todo o concelho",
    valor: "350 000 €",
    distancia: "3 km",
    concelho: "Leiria",
    anuncios: [
      {
        tipo: "Anúncio",
        numero: "D-1027/2026",
        data: "16/12/2026",
        motivo: "",
        ligacao: "https://dre.example.test/anuncios/D-1027-2026",
      },
    ],
    lotes: [
      {
        numero: "1",
        obra: "Reparação de passeios em todo o concelho",
        avisos: [],
        valor: "350 000 €",
        prazo: "180 dias",
        distrito: "Leiria",
        concelho: "Leiria",
        freguesia: "Todo o concelho",
        distancia: "3 km",
        categoria: "Vias de comunicação, obras de urbanização e outras infraestruturas",
        origem: "CPV",
      },
    ],
    factos: [
      { label: "Entidade adjudicante", value: "Município de Vale do Sol" },
      { label: "Publicação", value: "16/12/2026" },
      { label: "Prazo de entrega", value: "02/01/2027 17:00" },
      { label: "Plataforma", value: "—" },
      { label: "Estado", value: "Aberto" },
    ],
  },
  {
    titulo: "Conservação corrente das estradas municipais",
    valor: "600 000 €",
    distancia: "Indeterminada",
    concelho: "Indeterminado",
    anuncios: [
      {
        tipo: "Anúncio",
        numero: "D-1025/2026",
        data: "15/12/2026",
        motivo: "",
        ligacao: "https://dre.example.test/anuncios/D-1025-2026",
      },
    ],
    lotes: [
      {
        numero: "1",
        obra: "Conservação corrente das estradas municipais",
        avisos: ["Vários locais"],
        valor: "600 000 €",
        prazo: "365 dias",
        distrito: "—",
        concelho: "—",
        freguesia: "—",
        distancia: "—",
        categoria: "Vias de comunicação, obras de urbanização e outras infraestruturas",
        origem: "CPV",
      },
    ],
    factos: [
      { label: "Entidade adjudicante", value: "Município de Serra Dourada" },
      { label: "Publicação", value: "15/12/2026" },
      { label: "Prazo de entrega", value: "30/12/2026 17:00" },
      { label: "Plataforma", value: "—" },
      { label: "Estado", value: "Aberto" },
    ],
  },
  {
    titulo: "Pavimentação de caminhos agrícolas da Charneca Verde",
    valor: "Indeterminado",
    distancia: "14–34 km",
    concelho: "Pombal",
    anuncios: [
      {
        tipo: "Anúncio",
        numero: "D-1006/2026",
        data: "15/12/2026",
        motivo: "",
        ligacao: "https://dre.example.test/anuncios/D-1006-2026",
      },
    ],
    lotes: [
      {
        numero: "1",
        obra: "Caminhos agrícolas: lote Norte",
        avisos: [],
        valor: "120 000 €",
        prazo: "90 dias",
        distrito: "Leiria",
        concelho: "Pombal",
        freguesia: "Carnide",
        distancia: "17 km",
        categoria: "Vias de comunicação, obras de urbanização e outras infraestruturas",
        origem: "CPV",
      },
      {
        numero: "2",
        obra: "Caminhos agrícolas: lote Centro",
        avisos: [],
        valor: "95 000 €",
        prazo: "75 dias",
        distrito: "Leiria",
        concelho: "Pombal",
        freguesia: "Redinha",
        distancia: "34 km",
        categoria: "Vias de comunicação, obras de urbanização e outras infraestruturas",
        origem: "CPV",
      },
      {
        numero: "3",
        obra: "Caminhos agrícolas: lote Sul",
        avisos: ["Valor não indicado no anúncio"],
        valor: "—",
        prazo: "60 dias",
        distrito: "Leiria",
        concelho: "Pombal",
        freguesia: "Meirinhas",
        distancia: "14 km",
        categoria: "Vias de comunicação, obras de urbanização e outras infraestruturas",
        origem: "CPV",
      },
    ],
    factos: [
      { label: "Entidade adjudicante", value: "Comunidade Intermunicipal da Charneca Verde" },
      { label: "Publicação", value: "15/12/2026" },
      { label: "Prazo de entrega", value: "05/01/2027 17:00" },
      { label: "Plataforma", value: "Plataforma de Contratação Demo" },
      { label: "Estado", value: "Aberto" },
    ],
  },
  {
    titulo: "Ampliação da Escola Básica do Pinhal",
    valor: "1 410 000 €",
    distancia: "4 km",
    concelho: "Leiria",
    anuncios: [
      {
        tipo: "Anúncio",
        numero: "D-1001/2026",
        data: "14/12/2026",
        motivo: "",
        ligacao: "https://dre.example.test/anuncios/D-1001-2026",
      },
    ],
    lotes: [
      {
        numero: "1",
        obra: "Ampliação da Escola Básica do Pinhal: edifício novo",
        avisos: [],
        valor: "1 200 000 €",
        prazo: "365 dias",
        distrito: "Leiria",
        concelho: "Leiria",
        freguesia: "União das freguesias de Marrazes e Barosa",
        distancia: "4 km",
        categoria: "Edifícios e património construído",
        origem: "CPV",
      },
      {
        numero: "2",
        obra: "Ampliação da Escola Básica do Pinhal: campo de jogos",
        avisos: [],
        valor: "210 000 €",
        prazo: "120 dias",
        distrito: "Leiria",
        concelho: "Leiria",
        freguesia: "União das freguesias de Marrazes e Barosa",
        distancia: "4 km",
        categoria: "Outros trabalhos",
        origem: "CPV",
      },
    ],
    factos: [
      { label: "Entidade adjudicante", value: "Município de Vale do Sol" },
      { label: "Publicação", value: "14/12/2026" },
      { label: "Prazo de entrega", value: "03/01/2027 17:00" },
      { label: "Plataforma", value: "Plataforma de Contratação Demo" },
      { label: "Estado", value: "Aberto" },
    ],
  },
  {
    titulo: "Requalificação do Mercado Municipal de Salir",
    valor: "1 500 000 €",
    distancia: "45 km",
    concelho: "Caldas da Rainha",
    anuncios: [
      {
        tipo: "Anúncio",
        numero: "D-1014/2026",
        data: "14/12/2026",
        motivo: "",
        ligacao: "https://dre.example.test/anuncios/D-1014-2026",
      },
    ],
    lotes: [
      {
        numero: "1",
        obra: "Requalificação do Mercado Municipal de Salir",
        avisos: [],
        valor: "1 500 000 €",
        prazo: "360 dias",
        distrito: "Leiria",
        concelho: "Caldas da Rainha",
        freguesia: "União das freguesias de Caldas da Rainha - Santo Onofre e Serra do Bouro",
        distancia: "45 km",
        categoria: "Edifícios e património construído",
        origem: "CPV",
      },
    ],
    factos: [
      { label: "Entidade adjudicante", value: "Município de Vale do Sol" },
      { label: "Publicação", value: "14/12/2026" },
      { label: "Prazo de entrega", value: "04/01/2027 17:00" },
      { label: "Plataforma", value: "—" },
      { label: "Estado", value: "Aberto" },
    ],
  },
];
