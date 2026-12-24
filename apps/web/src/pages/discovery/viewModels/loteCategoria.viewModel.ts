import { categoriaName } from "../../../shared/modules/discovery/discovery.js";
import type { ListedLote } from "../../../shared/modules/discovery/discovery.js";

const originLabels = { manual: "manual", cpv: "CPV" } as const;

export type LoteCategoriaViewModel = {
  readonly loteId: string;
  readonly numero: number;
  readonly nome: string;
  readonly origem: string;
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
