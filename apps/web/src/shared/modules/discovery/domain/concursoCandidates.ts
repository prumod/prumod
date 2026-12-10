/** A concurso that matches a name and has a lote inside the radius. */
export type InsideCandidate = {
  readonly concursoId: string;
  readonly titulo: string;
  /** Whole km to its nearest lote with a point; null when none of its lotes inside has one. */
  readonly distanceKm: number | null;
  /** The distance is to the concelho's point («≈»). */
  readonly pointApproximate: boolean;
  /** The default listing shows one of its lotes. */
  readonly listed: boolean;
};

/**
 * A concurso that matches a name and has no lote inside the radius. It carries only what explains
 * the refusal: the title and the distance. Its id, entidade and valor never leave the module.
 */
export type OutsideCandidate = {
  readonly titulo: string;
  /** Whole km to its nearest lote with a point; null when none of its lotes has one («Todo o distrito»). */
  readonly distanceKm: number | null;
};

/** The concursos that a name finds, split by the company's radius. */
export type ConcursoCandidates = {
  readonly radiusKm: number;
  readonly inside: readonly InsideCandidate[];
  readonly outside: readonly OutsideCandidate[];
  /** More concursos match the name than the lists hold: the name is too common to list them all. */
  readonly cut: boolean;
  /** The lotes of the concursos found that the search did not read: only the nearest of each are. */
  readonly omittedLotes: number;
};
