/** What the discovery header says about the company that the search uses (PRD story 2). */
export type SearchProfile = {
  readonly name: string;
  readonly locationLabel: string;
  readonly radiusKm: number;
  readonly alvara: { readonly subcategorias: number; readonly categorias: readonly string[] };
};
