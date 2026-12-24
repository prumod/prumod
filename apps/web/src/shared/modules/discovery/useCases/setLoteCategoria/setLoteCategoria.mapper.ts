import type { CategoriaOfCpv } from "@prumod/shared/categorias";
import { categoriaFilterLabel } from "../../domain/loteFormat.js";

type LoteName = { readonly numero: number; readonly titulo: string };

const loteOf = ({ numero, titulo }: LoteName) => `lote ${numero} de «${titulo}»`;

export function presentCategoriaSet(lote: LoteName, categoria: CategoriaOfCpv): string {
  return `A categoria do ${loteOf(lote)} passou a ser «${categoriaFilterLabel(categoria)}» (manual).`;
}

export function presentCategoriaReset(lote: LoteName, categoria: CategoriaOfCpv): string {
  return `A categoria do ${loteOf(lote)} voltou à do CPV: «${categoriaFilterLabel(categoria)}».`;
}

export function presentLoteOutsideRadius(radiusKm: number): string {
  return `O lote está fora do raio de pesquisa de ${radiusKm} km.`;
}

export function presentLoteNotFound(): string {
  return "O lote já não existe.";
}

export function presentNoManualCategoria(): string {
  return "O lote não tem categoria manual para repor.";
}

export function presentSameManualCategoria(categoria: CategoriaOfCpv): string {
  return `O lote já tem a categoria manual «${categoriaFilterLabel(categoria)}».`;
}

export function presentCategoriaSetPending(lote: LoteName, categoria: CategoriaOfCpv): string {
  return `Mudar a categoria do ${loteOf(lote)} para «${categoriaFilterLabel(categoria)}» (manual).`;
}

export function presentCategoriaResetPending(lote: LoteName, categoria: CategoriaOfCpv): string {
  return `Repor a categoria do ${loteOf(lote)} à do CPV: «${categoriaFilterLabel(categoria)}».`;
}
