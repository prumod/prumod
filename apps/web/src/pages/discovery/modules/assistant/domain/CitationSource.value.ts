import { err, Exception, ok, Value } from "@prumod/shared/model";

/**
 * The closed list of fields a citation can take its excerpt from (design «Comments and citations
 * (context)»): the concurso's título, entidade, plataforma and texto, the anúncio's descrição das
 * alterações, and the lote's obra.
 */
export const CITABLE_FIELDS = [
  "titulo",
  "entidade",
  "plataforma",
  "texto",
  "descricaoAlteracoes",
  "obra",
] as const;

export type CitableField = (typeof CITABLE_FIELDS)[number];

/** The name each field has in the consulta, and in a citation's origin. */
export const citableFieldLabels: Readonly<Record<CitableField, string>> = {
  titulo: "título",
  entidade: "entidade adjudicante",
  plataforma: "plataforma",
  texto: "texto do anúncio",
  descricaoAlteracoes: "descrição das alterações",
  obra: "obra",
};

export class InvalidCitationTarget extends Exception("InvalidCitationTarget")<{
  message: string;
}> {
  constructor(field: CitableField) {
    super({
      message:
        field === "obra"
          ? "A obra cita-se a partir de um lote."
          : "Só a obra se cita a partir de um lote.",
    });
  }
}

export type CitationSourceInput = {
  readonly field: CitableField;
  readonly concursoId: string;
  /** The anúncio the field was read from: the current one, or the alteração that gave the text. */
  readonly anuncioId: string;
  /** Set exactly for the obra, which belongs to a lote. */
  readonly loteId: string | null;
};

/** Where an excerpt comes from: the field, and the concurso, anúncio and lote it belongs to. */
export type CitationSource = Value<"CitationSource", null, CitationSourceInput>;

export const CitationSource = {
  make: Value.make<CitationSource>()((input: CitationSourceInput) =>
    (input.field === "obra") === (input.loteId !== null)
      ? ok({ value: null, ...input })
      : err(new InvalidCitationTarget(input.field)),
  ),
};
