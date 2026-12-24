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

export type PublicLoteReadModel = {
  readonly id: string;
  readonly numero: number;
  readonly obra: string;
  readonly placeKind: LotePlaceKind;
  readonly placeId: string | null;
  readonly distritoCode: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly pointApproximate: boolean;
  readonly valorCents: number | null;
  readonly prazoExecucaoDias: number | null;
  readonly categoriaCpv: CategoriaId | null;
  readonly concurso: {
    readonly id: string;
    readonly titulo: string;
    readonly entidadeId: string;
    readonly entidadeDesignacao: string;
    readonly publicationDate: string;
    readonly deadline: Date | null;
    readonly alterado: boolean;
    readonly intencaoCancelamento: boolean;
    readonly lotesAlterados: boolean;
  };
};

export type CandidateLoteReadModel = PublicLoteReadModel & {
  readonly categoriaManual: CategoriaId | null;
};

export type ComparisonLoteReadModel = CandidateLoteReadModel & {
  readonly plataforma: string | null;
};
