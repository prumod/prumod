import type { CategoriaId } from "@prumod/shared/categorias";

export type LoteCategoriaChoice = {
  readonly companyId: string;
  readonly loteId: string;
  readonly categoria: CategoriaId;
  readonly setBy: { readonly kind: "person" | "assistant"; readonly userId: string };
};

export interface LoteCategoriaRepository {
  find(companyId: string, loteId: string): Promise<CategoriaId | null>;

  set(choice: LoteCategoriaChoice): Promise<void>;

  remove(companyId: string, loteId: string): Promise<void>;
}
