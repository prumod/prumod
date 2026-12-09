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

/** One prepared comment as the page lists it. */
export type ContextItemView = {
  readonly id: string;
  readonly kind: "comment";
  readonly author: ContextAuthor;
  readonly text: string;
  readonly targetKind: "lotes" | "places";
  readonly targets: readonly ContextTargetView[];
  readonly createdAt: string;
  readonly updatedAt: string;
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
