export type PrintedLocal = {
  readonly distrito: string;
  readonly concelho: string;
  readonly freguesia: string;
};

export type ParsedLote = {
  readonly numero: number;
  readonly obra: string;
  readonly valorCents: number | null;
  readonly cpv: string | null;
  readonly locais: readonly PrintedLocal[];
  readonly prazoExecucaoDias: number | null;
};

export type AlteredAnuncio = {
  readonly identificacao: string;
  readonly numero: string;
  readonly publicationDate: string;
};

export type ParsedAnuncio = {
  readonly identificacao: string;
  readonly numero: string;
  readonly publicationDate: string;
  readonly link: string;
  readonly alters: AlteredAnuncio | null;
  readonly motivo: string | null;
  readonly descricaoAlteracoes: string | null;
  readonly entidade: {
    readonly designacao: string;
    readonly nipcRaw: string | null;
  };
  readonly titulo: string;
  readonly plataforma: string | null;
  readonly deadline: Date | null;
  readonly texto: string;
  readonly lotes: readonly ParsedLote[];
};

export type AnuncioRead =
  | { readonly kind: "empreitada"; readonly anuncio: ParsedAnuncio }
  | { readonly kind: "outroContrato" }
  | { readonly kind: "unreadable"; readonly reason: string }
  | { readonly kind: "unavailable" };
