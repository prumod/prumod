export type RecolhaState =
  | "correuComConcursos"
  | "correuSemConcursos"
  | "falhou"
  | "aindaNaoCorreu";

export type RecolhaRun = {
  readonly lastOutcome: "ok" | "failed";
  readonly empreitadaAnuncios: number;
};

export function recolhaState(
  recolha: RecolhaRun | undefined,
  date: string,
  today: string,
): RecolhaState {
  if (recolha === undefined) return date < today ? "falhou" : "aindaNaoCorreu";

  if (recolha.lastOutcome === "failed") return "falhou";

  return recolha.empreitadaAnuncios > 0 ? "correuComConcursos" : "correuSemConcursos";
}
