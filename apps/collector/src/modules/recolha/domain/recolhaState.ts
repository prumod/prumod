import type { Recolha } from "./recolha.repository";

export type RecolhaState =
  | "correuComConcursos"
  | "correuSemConcursos"
  | "falhou"
  | "aindaNaoCorreu";

/**
 * The state the recolha of `date` shows on `today` (both Lisbon dates, YYYY-MM-DD): no run yet is
 * «ainda não correu» until the date has passed, then «falhou».
 */
export function recolhaState(
  recolha: Recolha | undefined,
  date: string,
  today: string,
): RecolhaState {
  if (recolha === undefined) return date < today ? "falhou" : "aindaNaoCorreu";

  if (recolha.lastOutcome === "failed") return "falhou";

  return recolha.empreitadaAnuncios > 0 ? "correuComConcursos" : "correuSemConcursos";
}
