import type { CategoriaId } from "@prumod/shared/categorias";

export const lotePlaceKinds = [
  "freguesia",
  "todoConcelho",
  "freguesiaPorIdentificar",
  "todoDistrito",
  "todoPais",
  "variosLocais",
  "localizacaoDesconhecida",
] as const;

export type LotePlaceKind = (typeof lotePlaceKinds)[number];

/** A lote as the repository reads it for any company: the public collected data, with the fields of its concurso. */
export type PublicLoteReadModel = {
  readonly id: string;
  readonly numero: number;
  readonly obra: string;
  readonly placeKind: LotePlaceKind;
  /** The leaf of the place tree; null exactly for «Vários locais» and «Localização desconhecida». */
  readonly placeId: string | null;
  readonly distritoCode: string | null;
  /** Null for «Todo o distrito», «Todo o país» and the two ⚠ kinds. */
  readonly latitude: number | null;
  readonly longitude: number | null;
  /** The concelho's point stands in for an unknown freguesia («≈»). */
  readonly pointApproximate: boolean;
  /** Null is «Valor não indicado no anúncio». */
  readonly valorCents: number | null;
  /** Null is «Prazo de execução não indicado no anúncio». */
  readonly prazoExecucaoDias: number | null;
  /** Null is «Por classificar». */
  readonly categoriaCpv: CategoriaId | null;
  readonly concurso: {
    readonly id: string;
    readonly titulo: string;
    readonly entidadeId: string;
    readonly entidadeDesignacao: string;
    /** The Lisbon date of its first anúncio, YYYY-MM-DD. */
    readonly publicationDate: string;
    /** Null is «Prazo de entrega não indicado no anúncio». */
    readonly deadline: Date | null;
    /** More than one anúncio. */
    readonly alterado: boolean;
    readonly intencaoCancelamento: boolean;
    readonly lotesAlterados: boolean;
  };
};

/**
 * A lote as the repository reads it for the listing of one company: the public lote and that
 * company's manual categoria, if it chose one (design «Concurso and its lotes», Categoria).
 */
export type CandidateLoteReadModel = PublicLoteReadModel & {
  /** The categoria the company chose for this lote; null when it chose none. */
  readonly categoriaManual: CategoriaId | null;
};

/**
 * A lote as the comparison reads it for one company: the listing's fields, with that company's
 * manual categoria, and the plataforma of its concurso.
 */
export type ComparisonLoteReadModel = CandidateLoteReadModel & {
  /** Null when the anúncio names no plataforma. */
  readonly plataforma: string | null;
};
