export type SearchProfile = {
  readonly name: string;
  readonly locationLabel: string;
  readonly location: { readonly latitude: number; readonly longitude: number };
  readonly radiusKm: number;
  readonly alvara: { readonly subcategorias: number; readonly categorias: readonly string[] };
};
