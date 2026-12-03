/** The state a publication date's recolha shows (design «Lote listing», rule 11). */
export type RecolhaState =
  | "correuComConcursos"
  | "correuSemConcursos"
  | "falhou"
  | "aindaNaoCorreu";

/** The part of a recolha row that decides the state: the latest run of its date. */
export type RecolhaRun = {
  readonly lastOutcome: "ok" | "failed";
  readonly empreitadaAnuncios: number;
};

/**
 * The state of the recolha of `date` on `today` (both Lisbon dates, YYYY-MM-DD): a date with no run
 * is «ainda não correu» until it has passed, then «falhou».
 */
export function recolhaState(
  recolha: RecolhaRun | undefined,
  date: string,
  today: string,
): RecolhaState {
  if (recolha === undefined) return date < today ? "falhou" : "aindaNaoCorreu";

  if (recolha.lastOutcome === "failed") return "falhou";

  return recolha.empreitadaAnuncios > 0 ? "correuComConcursos" : "correuSemConcursos";
}
