import type { Estado } from "./estado.js";
import type { ListedLote } from "./loteList.js";

/** One anúncio of a concurso, as the consulta lists it (PRD rule 17). */
export type AnuncioRecord = {
  readonly numero: string | null;
  /** YYYY-MM-DD, Lisbon. */
  readonly publicationDate: string;
  /** Null for an anúncio known only from an alteração's header: «sem ligação». */
  readonly link: string | null;
  /** True when the anúncio alters an earlier one, so it is an alteração. */
  readonly altera: boolean;
  readonly motivo: string | null;
  readonly descricaoAlteracoes: string | null;
};

/** A concurso as the repository reads it for the consulta: its own fields, not its lotes. */
export type ConcursoRecord = {
  readonly id: string;
  readonly titulo: string;
  readonly entidade: string;
  /** Null is «a plataforma não indicada». */
  readonly plataforma: string | null;
  /** YYYY-MM-DD, Lisbon: the first anúncio's date. */
  readonly publicationDate: string;
  /** Null is «Prazo de entrega não indicado no anúncio». */
  readonly deadline: Date | null;
  readonly alterado: boolean;
  readonly intencaoCancelamento: boolean;
  readonly lotesAlterados: boolean;
  /** Oldest first. */
  readonly anuncios: readonly AnuncioRecord[];
};

/** A lote in the consulta: the listed fields and the prazo de execução, in days. */
export type ConcursoLote = ListedLote & { readonly prazoExecucaoDias: number | null };

export type ConcursoDetail = {
  readonly id: string;
  readonly titulo: string;
  readonly entidade: string;
  readonly plataforma: string | null;
  readonly publicationDate: string;
  /** An ISO 8601 instant; null is «Prazo de entrega não indicado no anúncio». */
  readonly deadline: string | null;
  readonly estado: Estado;
  readonly alterado: boolean;
  readonly anuncios: readonly AnuncioRecord[];
  /** The lotes inside the company's radius, by number. */
  readonly lotes: readonly ConcursoLote[];
};

/**
 * What the consulta answers: the concurso, or why it does not open. A concurso opens when one of
 * its lotes is inside the radius (design «Action catalogue»).
 */
export type ConcursoOutcome =
  | { readonly outcome: "shown"; readonly concurso: ConcursoDetail }
  | {
      readonly outcome: "refused";
      readonly reason: "outsideRadius" | "notFound";
      readonly radiusKm: number;
    };
