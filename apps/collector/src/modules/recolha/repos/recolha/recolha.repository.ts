import type {
  RecolhaItemReadModel,
  RecolhaItemStatus,
  RecolhaReadModel,
} from "../../domain/recolha.readModel";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";

export interface RecolhaRepository {
  find(publicationDate: string): Promise<RecolhaReadModel | undefined>;
  findItem(fonte: "dr", identificacao: string): Promise<RecolhaItemReadModel | undefined>;
  countItems(publicationDate: string, status: RecolhaItemStatus): Promise<number>;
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
  /** Inserts or replaces the item. The date's row must exist. */
  saveItem(item: RecolhaItemReadModel, batch: WriteBatch): void;
  /** Records the outcome of a run; creates the date's row when missing. */
  recordRun(recolha: Omit<RecolhaReadModel, "closedAt">, batch: WriteBatch): void;
  /** Sets `closedAt` on every open date before `publicationDate`. */
  closeBefore(publicationDate: string, at: Date, batch: WriteBatch): void;
}
