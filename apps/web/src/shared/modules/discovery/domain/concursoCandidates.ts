export type InsideCandidate = {
  readonly concursoId: string;
  readonly titulo: string;
  readonly distanceKm: number | null;
  readonly pointApproximate: boolean;
  readonly listed: boolean;
};

export type OutsideCandidate = {
  readonly titulo: string;
  readonly distanceKm: number | null;
};

export type ConcursoCandidates = {
  readonly radiusKm: number;
  readonly inside: readonly InsideCandidate[];
  readonly outside: readonly OutsideCandidate[];
  readonly cut: boolean;
  readonly omittedLotes: number;
};
