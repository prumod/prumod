/** One execution place of section 9, as the anúncio prints it. */
export type PrintedLocal = {
  readonly distrito: string;
  readonly concelho: string;
  readonly freguesia: string;
};

export type ParsedLote = {
  /** The `k` of «LOT-000k»; 1 for the implicit lote of a concurso without lotes. */
  readonly numero: number;
  readonly obra: string;
  /** «Preço base s/IVA» in cents; null when the anúncio does not state it. */
  readonly valorCents: number | null;
  /** The 8 digits of «Vocabulário Principal»; null when the anúncio does not state it. */
  readonly cpv: string | null;
  /** Section 9 for this lote: one entry per printed place. */
  readonly locais: readonly PrintedLocal[];
  /** Section 10 in days; null when it is missing or stated in another unit. */
  readonly prazoExecucaoDias: number | null;
};

/** The anúncio that an alteração names in its header line. */
export type AlteredAnuncio = {
  readonly identificacao: string;
  readonly numero: string;
  readonly publicationDate: string;
};

/** An empreitada anúncio read from the Diário da República, as plain data. */
export type ParsedAnuncio = {
  /** The IdIncm. */
  readonly identificacao: string;
  /** «28442/2026». */
  readonly numero: string;
  /** Lisbon calendar date, YYYY-MM-DD. */
  readonly publicationDate: string;
  /** The PDF's address on the Diário da República; the PDF itself is never stored. */
  readonly link: string;
  /** Set when the anúncio is an alteração of another one. */
  readonly alters: AlteredAnuncio | null;
  /** Section 29's «Motivo da Alteração»; null for an original, or when the alteração omits it. */
  readonly motivo: string | null;
  /** Section 29's «Descrição das Alterações»; null for an original, or when it is omitted. */
  readonly descricaoAlteracoes: string | null;
  readonly entidade: {
    readonly designacao: string;
    /** Section 1, field 1.3, as printed; null when absent. */
    readonly nipcRaw: string | null;
  };
  /** «Designação do contrato». */
  readonly titulo: string;
  readonly plataforma: string | null;
  /** «Prazo para apresentação das propostas»; null when the anúncio does not state it. */
  readonly deadline: Date | null;
  /** The anúncio's text without section 28, which names its authors. */
  readonly texto: string;
  readonly lotes: readonly ParsedLote[];
};

/** What reading one feed item gives. */
export type AnuncioRead =
  | { readonly kind: "empreitada"; readonly anuncio: ParsedAnuncio }
  | { readonly kind: "outroContrato" }
  | { readonly kind: "unreadable"; readonly reason: string }
  /** The source could not fetch it this time (an outage, a timeout, a 429 or a 5xx). */
  | { readonly kind: "unavailable" };
