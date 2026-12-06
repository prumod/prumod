import type { LotePlaceKind } from "./candidateLote.readModel.js";

/** A lote as a citation's origin reads it: its number, and the place the company's radius measures. */
export type LoteSummaryReadModel = {
  readonly id: string;
  readonly numero: number;
  readonly placeKind: LotePlaceKind;
  readonly placeId: string | null;
  readonly distritoCode: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
};

/**
 * A concurso as a citation's origin reads it: its título, its anúncios' ids and numbers, and its
 * lotes' places. Nothing else of its data: no texto, no entidade, no plataforma.
 */
export type ConcursoSummaryReadModel = {
  readonly id: string;
  readonly titulo: string;
  readonly anuncios: readonly { readonly id: string; readonly numero: string | null }[];
  readonly lotes: readonly LoteSummaryReadModel[];
};
