import type { concursoFacts } from "./concursoFacts.js";
import type { CategoriaOfCpv } from "@prumod/shared/categorias";
import type { RecolhaState } from "@prumod/shared/recolha";
import type { PlaceKind } from "@prumod/shared/places";
import type { Estado } from "./estado.js";
import type { CategoriaOrigin } from "./loteCategoria.js";

export type PlaceNode = {
  readonly id: string;
  readonly kind: PlaceKind;
  readonly name: string;
  readonly lotes: number;
  readonly children: readonly PlaceNode[];
  readonly marker: PlaceMarker | null;
};

export type PlaceMarker = {
  readonly latitude: number;
  readonly longitude: number;
  readonly pointInsideRadius: boolean;
};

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
  readonly categoria: CategoriaOfCpv;
  readonly categoriaOrigem: CategoriaOrigin;
  readonly valorCents: number | null;
  readonly place: {
    readonly distrito: string | null;
    readonly concelho: string | null;
    readonly freguesia: string | null;
  };
  readonly distanceKm: number | null;
  readonly pointApproximate: boolean;
  readonly warnings: readonly LoteWarning[];
};

export type ConcursoGroup = {
  readonly facts: ReturnType<typeof concursoFacts>;
  readonly concursoId: string;
  readonly titulo: string;
  readonly publicationDate: string;
  readonly deadline: string | null;
  readonly estado: Estado;
  readonly alterado: boolean;
  readonly lotes: readonly ListedLote[];
  readonly prototype?: {
    readonly entidade: string;
    readonly execucaoDias: Readonly<Record<string, number | null>>;
  };
};

export type RecolhaDate = {
  readonly date: string;
  readonly state: RecolhaState;
};

export type EntidadeOption = {
  readonly id: string;
  readonly designacao: string;
  readonly lotes: number;
};

export type LoteList = {
  readonly filters: {
    readonly distanceKm: number;
    readonly valorApplied: boolean;
    readonly entidadeIds: readonly string[];
    readonly categorias: readonly CategoriaOfCpv[];
    readonly placeIds: readonly string[];
  };
  readonly placeTree: PlaceNode;
  readonly entidadeOptions: readonly EntidadeOption[];
  readonly categoriaOptions: readonly CategoriaOfCpv[];
  readonly count: number;
  readonly groups: readonly ConcursoGroup[];
  readonly recolhas: readonly RecolhaDate[];
};
