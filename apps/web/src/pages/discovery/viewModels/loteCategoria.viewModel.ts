import { categoriaName } from "../../../shared/modules/discovery/discovery.js";
import type { ListedLote } from "../../../shared/modules/discovery/discovery.js";

const originLabels = { manual: "manual", cpv: "CPV" } as const;

/** The categoria of a lote as the page shows it, with its origin and whether it can be reset. */
export type LoteCategoriaViewModel = {
  readonly loteId: string;
  readonly numero: number;
  /** «1.ª Edifícios e património construído»'s name, or «Por classificar». */
  readonly nome: string;
  /** «manual» or «CPV». */
  readonly origem: string;
  /** True for the company's own choice: only then «Repor categoria do CPV» is offered. */
  readonly repor: boolean;
};

export const LoteCategoriaViewModel = {
  fromDomain(lote: Pick<ListedLote, "id" | "numero" | "categoria" | "categoriaOrigem">) {
    return {
      loteId: lote.id,
      numero: lote.numero,
      nome: categoriaName(lote.categoria),
      origem: originLabels[lote.categoriaOrigem],
      repor: lote.categoriaOrigem === "manual",
    } satisfies LoteCategoriaViewModel;
  },
};
