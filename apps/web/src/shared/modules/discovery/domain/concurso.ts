import type { Estado } from "./estado.js";
import type { ListedLote } from "./loteList.js";

export type AnuncioRecord = {
  readonly id: string;
  readonly isCurrent: boolean;
  readonly numero: string | null;
  readonly publicationDate: string;
  readonly link: string | null;
  readonly altera: boolean;
  readonly motivo: string | null;
  readonly descricaoAlteracoes: string | null;
};

export type ConcursoLote = ListedLote & { readonly prazoExecucaoDias: number | null };

export type ConcursoDetail = {
  readonly id: string;
  readonly titulo: string;
  readonly entidade: string;
  readonly plataforma: string | null;
  readonly publicationDate: string;
  readonly deadline: string | null;
  readonly estado: Estado;
  readonly alterado: boolean;
  readonly anuncios: readonly AnuncioRecord[];
  readonly lotes: readonly ConcursoLote[];
};

export type ConcursoOutcome =
  | { readonly outcome: "shown"; readonly concurso: ConcursoDetail }
  | {
      readonly outcome: "refused";
      readonly reason: "outsideRadius" | "notFound";
      readonly radiusKm: number;
    };
