/** An annex I categoria, identified by its number: «1» is the 1.ª categoria. */
export type CategoriaId = "1" | "2" | "3" | "4" | "5";

/** What a lote gets when its CPV says no work type (PRD rule 13); also a value of the categoria filter. */
export const POR_CLASSIFICAR = "porClassificar";

export type CategoriaOfCpv = CategoriaId | typeof POR_CLASSIFICAR;

export type Categoria = {
  id: CategoriaId;
  name: string;
};

/** An annex I subcategoria's code: its categoria, a dot, its number inside that categoria, as in «2.10». */
export type SubcategoriaId = `${CategoriaId}.${number}`;

export type Subcategoria = {
  id: SubcategoriaId;
  categoria: CategoriaId;
  /** The number the annex prints inside the categoria («10.ª» is 10); it restarts in each categoria. */
  number: number;
  name: string;
};

export type CpvPrefixEntry = {
  /** Leading digits of a CPV code, 3 to 8 of them, without the check digit. */
  prefix: string;
  categoria: CategoriaOfCpv;
  /** The CPV 2008 label of the code or group, for the maintainer who reviews the table. */
  label: string;
};
