import type { LotePlaceKind } from "./candidateLote.readModel.js";

export type LoteSummaryReadModel = {
  readonly id: string;
  readonly numero: number;
  readonly placeKind: LotePlaceKind;
  readonly placeId: string | null;
  readonly distritoCode: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
};

export type ConcursoSummaryReadModel = {
  readonly id: string;
  readonly titulo: string;
  readonly anuncios: readonly { readonly id: string; readonly numero: string | null }[];
  readonly lotes: readonly LoteSummaryReadModel[];
};
