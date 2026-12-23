import type { RecolhaItemReadModel, RecolhaReadModel } from "../../domain/recolha.readModel";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";

/**
 * Two runs can overlap: the workflows take turns, but nothing stops a run started outside them. So
 * no write takes a number that the caller worked out from a read: the repository counts when the
 * batch commits.
 */
export interface RecolhaRepository {
  find(publicationDate: string): Promise<RecolhaReadModel | undefined>;
  findItem(fonte: "dr", identificacao: string): Promise<RecolhaItemReadModel | undefined>;
  /** The distinct `lastError` codes of the date's «por ler» items. */
  porLerReasons(publicationDate: string): Promise<(string | null)[]>;
  /** The dates whose count of empreitadas differs from the number of their empreitada items. */
  staleCountDates(): Promise<string[]>;
  /** Every «por ler» item, whatever its date, oldest first: by date, then by IdIncm. */
  listPorLer(): Promise<RecolhaItemReadModel[]>;
  /**
   * Marks the date's run failed, creating its row when missing, so a run that stops before
   * `recordRun` reads «falhou» even after an earlier run that went well. Keeps the count.
   */
  start(publicationDate: string, at: Date, batch: WriteBatch): void;
  /**
   * Records one more attempt at the item, the first when it is new. The first sighting stays, and so
   * does the result of an item that is no longer «por ler», unless this attempt stored its
   * empreitada: a run that could not read it does not undo the run that could. The date's row must
   * exist.
   */
  saveItem(item: Omit<RecolhaItemReadModel, "attempts">, batch: WriteBatch): void;
  /** Records the outcome of a run and counts the date's empreitadas; creates its row when missing. */
  recordRun(
    recolha: Omit<RecolhaReadModel, "closedAt" | "empreitadaAnuncios">,
    batch: WriteBatch,
  ): void;
  /**
   * Puts back the outcome and the run time that `start` replaced at `startedAt`. A date that another
   * run has marked or recorded since then keeps what that run wrote.
   */
  undoStart(
    before: Pick<RecolhaReadModel, "publicationDate" | "lastOutcome" | "lastRunAt">,
    startedAt: Date,
    batch: WriteBatch,
  ): void;
  /** Counts the date's empreitadas again and changes nothing else; a date without a row stays so. */
  refreshCount(publicationDate: string, batch: WriteBatch): void;
  /** Sets `closedAt` on every open date before `publicationDate`. */
  closeBefore(publicationDate: string, at: Date, batch: WriteBatch): void;
}
