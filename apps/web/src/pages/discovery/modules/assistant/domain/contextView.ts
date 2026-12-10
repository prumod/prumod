import type { CitableField } from "./CitationSource.value.js";
import type { ContextAuthor } from "./ContextItem.entity.js";

/** One lote or place a comment refers to, named as the person reads it. */
export type ContextTargetView = {
  readonly id: string;
  /** «Escola Básica de Marrazes» for a lote, «concelho de Leiria» for a place. */
  readonly name: string;
  /**
   * «Lote 1 de «Escola Básica de Marrazes»» for a lote; the name for a place. A target that the
   * company's radius leaves outside shows no more than the design allows: for a lote, «Mercado» ·
   * fora do raio (27 km; raio de 10 km) (concurso title, distance and radius); for a place, its
   * name and «fora do raio».
   */
  readonly label: string;
  /** Whether the company's radius leaves the target outside: it stays, but it makes no mark. */
  readonly outsideRadius: boolean;
};

type ContextItemBase = {
  readonly id: string;
  readonly author: ContextAuthor;
  /** The comment's text, or the citation's note. */
  readonly text: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};

/** One prepared comment, as the page lists it. */
export type CommentItemView = ContextItemBase & {
  readonly kind: "comment";
  readonly targetKind: "lotes" | "places";
  readonly targets: readonly ContextTargetView[];
};

/** One prepared citation, as the page lists it. */
export type CitationItemView = ContextItemBase & {
  readonly kind: "citation";
  readonly field: CitableField;
  /**
   * «Escola Básica de Marrazes · Anúncio 1001/2026 · entidade adjudicante». Outside the radius it
   * shows the title, the distance and the radius only: «Mercado» · fora do raio (...).
   */
  readonly origin: string;
  /** The excerpt, or null when the radius leaves the concurso outside: its data is not shown. */
  readonly excerpt: string | null;
  readonly outsideRadius: boolean;
};

export type ContextItemView = CommentItemView | CitationItemView;

/** The items that went with one message, in the order they were sent, as the conversation shows them. */
export type SentContextView = {
  readonly messageId: string;
  readonly items: readonly ContextItemView[];
};

/** The person's unsent context and the marks it puts on lotes and places. */
export type ContextView = {
  readonly items: readonly ContextItemView[];
  /** The lotes and places that one of the person's comments refers to. */
  readonly marks: {
    readonly loteIds: readonly string[];
    readonly placeIds: readonly string[];
  };
};
