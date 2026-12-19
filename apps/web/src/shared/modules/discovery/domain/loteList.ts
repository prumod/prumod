import type { concursoFacts } from "./concursoFacts.js";
import type { CategoriaOfCpv } from "@prumod/shared/categorias";
import type { RecolhaState } from "@prumod/shared/recolha";
import type { PlaceKind } from "@prumod/shared/places";
import type { Estado } from "./estado.js";
import type { CategoriaOrigin } from "./loteCategoria.js";

/**
 * A place of the radius's tree, with the lotes of the current filters on it: a leaf counts its own
 * lotes, and any other place counts its places below it. «Todo o país» counts its own lotes only.
 */
export type PlaceNode = {
  readonly id: string;
  readonly kind: PlaceKind;
  readonly name: string;
  readonly lotes: number;
  /** The places inside the radius directly below this one, in tree order. */
  readonly children: readonly PlaceNode[];
  /** Where a concelho stands on the map; null for every other place. */
  readonly marker: PlaceMarker | null;
};

/** A concelho's point, and whether the radius admits that point. */
export type PlaceMarker = {
  readonly latitude: number;
  readonly longitude: number;
  /** False when the concelho's point is outside the radius, with some of its freguesias inside it. */
  readonly pointInsideRadius: boolean;
};

/** A reason to look twice at a lote: data the anúncio lacks, or a change to its lotes (⚠). */
export type LoteWarning =
  | "variosLocais"
  | "localizacaoDesconhecida"
  | "valorNaoIndicado"
  | "lotesAlterados"
  | "prazoNaoIndicado";

export type ListedLote = {
  readonly id: string;
  readonly numero: number;
  readonly obra: string;
  /** The categoria the company sees: its manual choice, else the CPV one. */
  readonly categoria: CategoriaOfCpv;
  readonly categoriaOrigem: CategoriaOrigin;
  readonly valorCents: number | null;
  /** The name of each level of the lote's place, down to its leaf; null for the levels below it. */
  readonly place: {
    readonly distrito: string | null;
    readonly concelho: string | null;
    readonly freguesia: string | null;
  };
  /** Whole km from the company; null when the lote has no point. */
  readonly distanceKm: number | null;
  /** The distance is to the concelho's point, because the freguesia is not in the CAOP («≈»). */
  readonly pointApproximate: boolean;
  readonly warnings: readonly LoteWarning[];
};

export type ConcursoGroup = {
  readonly facts: ReturnType<typeof concursoFacts>;
  readonly concursoId: string;
  readonly titulo: string;
  /** YYYY-MM-DD, Lisbon. */
  readonly publicationDate: string;
  /** An ISO 8601 instant; null is «Prazo de entrega não indicado no anúncio». */
  readonly deadline: string | null;
  readonly estado: Estado;
  /** The concurso has more than one anúncio: the mark «Alterado». */
  readonly alterado: boolean;
  readonly lotes: readonly ListedLote[];
};

/** The state of the recolha of one publication date. */
export type RecolhaDate = {
  /** YYYY-MM-DD, Lisbon. */
  readonly date: string;
  readonly state: RecolhaState;
};

/** One entidade adjudicante offered by the filter, with its lotes under every other active filter. */
export type EntidadeOption = {
  readonly id: string;
  readonly designacao: string;
  readonly lotes: number;
};

/** The lotes within the company's radius, grouped by concurso, in the order that the search chose. */
export type LoteList = {
  /** The filters as applied: the distance is the effective one, never past the radius. */
  readonly filters: {
    readonly distanceKm: number;
    /** True when a valid valor range (not min > max) was applied to the listing. */
    readonly valorApplied: boolean;
    /** The entidade ids as applied: unknown ids drop out. */
    readonly entidadeIds: readonly string[];
    /** The categorias as applied: ids outside the company's alvará drop out. */
    readonly categorias: readonly CategoriaOfCpv[];
    /** The place filter as applied: only the chosen places that are still inside the radius. */
    readonly placeIds: readonly string[];
  };
  /** «Todo o país», with every place inside the radius below it, counted under the current filters. */
  readonly placeTree: PlaceNode;
  /** Entidades of the lotes passing every other filter, plus any chosen entidade with 0, alphabetical. */
  readonly entidadeOptions: readonly EntidadeOption[];
  /** Categorias of the company's alvará in annex I order, plus «Por classificar». */
  readonly categoriaOptions: readonly CategoriaOfCpv[];
  readonly count: number;
  readonly groups: readonly ConcursoGroup[];
  /**
   * The recolha state of each date of the publication range, when the range has both ends and at
   * most a year; empty otherwise.
   */
  readonly recolhas: readonly RecolhaDate[];
};
