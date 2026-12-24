import { err, Exception, ok, Value } from "@prumod/shared/model";

export const CITABLE_FIELDS = [
  "titulo",
  "entidade",
  "plataforma",
  "texto",
  "descricaoAlteracoes",
  "obra",
] as const;

export type CitableField = (typeof CITABLE_FIELDS)[number];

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
  readonly anuncioId: string;
  readonly loteId: string | null;
};

export type CitationSource = Value<"CitationSource", null, CitationSourceInput>;

export const CitationSource = {
  make: Value.make<CitationSource>()((input: CitationSourceInput) =>
    (input.field === "obra") === (input.loteId !== null)
      ? ok({ value: null, ...input })
      : err(new InvalidCitationTarget(input.field)),
  ),
};
