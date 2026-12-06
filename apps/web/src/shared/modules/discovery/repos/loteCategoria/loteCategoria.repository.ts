import type { CategoriaId } from "@prumod/shared/categorias";

/** One company's choice of categoria for one lote, and who made it. */
export type LoteCategoriaChoice = {
  readonly companyId: string;
  readonly loteId: string;
  readonly categoria: CategoriaId;
  /** The person, or the person the assistant acted for. */
  readonly setBy: { readonly kind: "person" | "assistant"; readonly userId: string };
};

/** The companies' manual categorias of lotes: one record per company and lote, never on the public lote. */
export interface LoteCategoriaRepository {
  /** The categoria this company chose for this lote, or null when it chose none. */
  find(companyId: string, loteId: string): Promise<CategoriaId | null>;

  /** Records the choice, replacing the company's earlier one for the lote. */
  set(choice: LoteCategoriaChoice): Promise<void>;

  /** Removes the company's choice for the lote; the lote then shows the CPV categoria. */
  remove(companyId: string, loteId: string): Promise<void>;
}
