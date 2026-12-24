import type { PublicLoteReadModel } from "./candidateLote.readModel.js";

export type TitleMatchesReadModel = {
  readonly lotes: PublicLoteReadModel[];
  readonly omittedLotes: number;
};
