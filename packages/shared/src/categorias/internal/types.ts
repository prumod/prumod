export type CategoriaId = "1" | "2" | "3" | "4" | "5";

export const POR_CLASSIFICAR = "porClassificar";

export type CategoriaOfCpv = CategoriaId | typeof POR_CLASSIFICAR;

export type Categoria = {
  id: CategoriaId;
  name: string;
};

export type SubcategoriaId = `${CategoriaId}.${number}`;

export type Subcategoria = {
  id: SubcategoriaId;
  categoria: CategoriaId;
  number: number;
  name: string;
};

export type CpvPrefixEntry = {
  prefix: string;
  categoria: CategoriaOfCpv;
  label: string;
};
