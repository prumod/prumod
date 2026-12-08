import type { PublicLoteReadModel } from "./candidateLote.readModel.js";

/** The lotes that a title search read, and how many lotes of those concursos it left unread. */
export type TitleMatchesReadModel = {
  readonly lotes: PublicLoteReadModel[];
  readonly omittedLotes: number;
};
